import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.RPLEARN_TEST_CAPTURE = 'true';
process.env.DISABLE_RATE_LIMIT = 'true';

import app from '../src/app.js';
import { pool, query } from '../src/config/db.js';
import {
  _setMailTransportForTest,
  _clearTestNotifications,
} from '../src/services/notificationService.js';
import { _setGoogleVerifierForTest } from '../src/services/googleAuthService.js';
import { createNotification } from '../src/services/notificationEventService.js';

let server;
let baseUrl;
const createdUserIds = [];

const RUN_ID = Date.now();
let stuAId = null;
let stuAEmail = `comp_stu_a_${RUN_ID}@rplearn.ac.id`;
let stuAToken = '';

let stuBId = null;
let stuBEmail = `comp_stu_b_${RUN_ID}@rplearn.ac.id`;
let stuBToken = '';

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Completion Student A', email: stuAEmail, password: 'Password123!' }),
  });
  const jsonA = await regA.json();
  stuAId = jsonA.data.user.id;
  stuAToken = jsonA.data.token;
  createdUserIds.push(stuAId);

  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Completion Student B', email: stuBEmail, password: 'Password123!' }),
  });
  const jsonB = await regB.json();
  stuBId = jsonB.data.user.id;
  stuBToken = jsonB.data.token;
  createdUserIds.push(stuBId);
});

after(async () => {
  _setGoogleVerifierForTest(null);
  _clearTestNotifications();
  if (createdUserIds.length > 0) {
    try {
      await query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    } catch {
      // ignore
    }
  }
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

// =========================================================================
// 1. PASSWORD RESET — NODEMAILER SMTP DELIVERY & FAILURE HANDLING
// =========================================================================

test('COMP 01: Password reset SMTP email delivery via Nodemailer transport & safe failure handling', async () => {
  const sentEmails = [];
  _setMailTransportForTest({
    async sendMail(mailOptions) {
      sentEmails.push(mailOptions);
      return { messageId: `<test-${Date.now()}@rplearn.local>` };
    },
  });

  const okRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: stuAEmail }),
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  // Token tidak pernah dikembalikan di response API
  assert.equal(okJson.data, undefined);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, stuAEmail);
  assert.ok(sentEmails[0].text.includes('/reset-password?token='));

  // Simulasi kegagalan SMTP (ECONNREFUSED) -> endpoint tetap aman dan tidak crash 500
  _setMailTransportForTest({
    async sendMail() {
      const err = new Error('SMTP connection refused');
      err.code = 'ECONNREFUSED';
      throw err;
    },
  });

  const failRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: stuAEmail }),
  });
  assert.equal(failRes.status, 200);
  _setMailTransportForTest(null);
});

// =========================================================================
// 2. NOTIFICATION EVENT PRODUCERS & DUPLICATE PREVENTION
// =========================================================================

test('COMP 02: Business event notification generation (exam completion) & duplicate prevention via event_key', async () => {
  // 1. Selesaikan Exam Check 1 -> otomatis memicu notifikasi hasil ujian untuk Student A
  const startRes = await fetch(`${baseUrl}/api/exams/1/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuAToken}` },
  });
  const attemptId = (await startRes.json()).data.attempt.id;

  const submitRes = await fetch(`${baseUrl}/api/exams/1/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ attempt_id: attemptId, answers: [] }),
  });
  assert.equal(submitRes.status, 200);

  const notifRes = await fetch(`${baseUrl}/api/notifications`, {
    headers: { Authorization: `Bearer ${stuAToken}` },
  });
  assert.equal(notifRes.status, 200);
  const notifJson = await notifRes.json();
  assert.ok(notifJson.unread_count >= 1);
  assert.ok(notifJson.data.some((n) => n.type === 'exam_result'));

  // 2. Pencegahan duplikasi notifikasi dengan event_key sama
  const key = `dedup_test_${RUN_ID}`;
  const first = await createNotification({
    userId: stuAId,
    type: 'info',
    title: 'Dedup Test',
    message: 'Pesan pertama',
    eventKey: key,
  });
  const second = await createNotification({
    userId: stuAId,
    type: 'info',
    title: 'Dedup Test',
    message: 'Pesan duplikat',
    eventKey: key,
  });
  assert.ok(first !== null);
  assert.equal(second, null, 'Notifikasi duplikat dengan event_key sama harus ditolak');
});

// =========================================================================
// 3. GOOGLE OAUTH 2.0 TOKEN VALIDATION & SAFE ACCOUNT LINKING
// =========================================================================

test('COMP 03: Google OAuth unconfigured returns 503, token validation rejects bad iss/aud/unverified, & safe account linking works', async () => {
  // 1. Config check tanpa kredensial -> configured: false, POST /api/auth/google -> 503
  _setGoogleVerifierForTest(null);
  const cfgRes = await fetch(`${baseUrl}/api/auth/google/config`);
  assert.equal(cfgRes.status, 200);
  assert.equal((await cfgRes.json()).data.configured, false);

  const unconfRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: 'dummy_token_value_longer_than_20_chars' }),
  });
  assert.equal(unconfRes.status, 503);

  // 2. Invalid issuer -> 401
  _setGoogleVerifierForTest(async () => ({
    sub: `google_sub_${RUN_ID}`,
    email: stuAEmail,
    email_verified: true,
    iss: 'https://evil-issuer.example.com',
    aud: 'test-client-id',
    _testExpectedAud: 'test-client-id',
    exp: Math.floor(Date.now() / 1000) + 3600,
  }));
  const badIssRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: 'valid_format_token_for_bad_issuer_test' }),
  });
  assert.equal(badIssRes.status, 401);

  // 3. Unverified email in Google token -> 403
  _setGoogleVerifierForTest(async () => ({
    sub: `google_sub_${RUN_ID}`,
    email: stuAEmail,
    email_verified: false,
    iss: 'https://accounts.google.com',
    aud: 'test-client-id',
    _testExpectedAud: 'test-client-id',
    exp: Math.floor(Date.now() / 1000) + 3600,
  }));
  const unverifiedRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: 'valid_format_token_for_unverified_email' }),
  });
  assert.equal(unverifiedRes.status, 403);

  // 4. Valid Google ID token -> menautkan akun existing stuA & menerbitkan JWT dengan role asli ('student')
  const googleSubA = `google_sub_a_${RUN_ID}`;
  _setGoogleVerifierForTest(async () => ({
    sub: googleSubA,
    email: stuAEmail,
    name: 'Completion Student A',
    email_verified: true,
    iss: 'https://accounts.google.com',
    aud: 'test-client-id',
    _testExpectedAud: 'test-client-id',
    exp: Math.floor(Date.now() / 1000) + 3600,
  }));

  const linkRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: 'valid_google_id_token_for_student_a', role: 'admin' }), // role manipulasi diabaikan!
  });
  assert.equal(linkRes.status, 200);
  const linkJson = await linkRes.json();
  assert.equal(linkJson.data.account_linked, true);
  assert.equal(linkJson.data.user.role, 'student');
  assert.ok(linkJson.data.token);

  // 5. Account takeover protection: Google sub lain dengan email stuA -> ditolak 409!
  _setGoogleVerifierForTest(async () => ({
    sub: `different_google_sub_${RUN_ID}`,
    email: stuAEmail,
    email_verified: true,
    iss: 'https://accounts.google.com',
    aud: 'test-client-id',
    _testExpectedAud: 'test-client-id',
    exp: Math.floor(Date.now() / 1000) + 3600,
  }));
  const takeoverRes = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: 'valid_google_id_token_takeover_attempt' }),
  });
  assert.equal(takeoverRes.status, 409);

  _setGoogleVerifierForTest(null);
});

// =========================================================================
// 4. LEARNING TIME TRACKING — LIFECYCLE, ANTI-MANIPULATION & OWNERSHIP
// =========================================================================

test('COMP 04: Learning session start/reuse/end, anti client duration manipulation, IDOR protection, & separated summary', async () => {
  // 1. Start session submaterial 1
  const start1 = await fetch(`${baseUrl}/api/learning-sessions/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ submaterial_id: 1 }),
  });
  assert.equal(start1.status, 201);
  const sess1 = (await start1.json()).data.session;
  assert.equal(sess1.status, 'active');

  // 2. Start ulang submaterial 1 yang sama -> idempoten (reused: true, tidak membuat sesi overlap)
  const reuse1 = await fetch(`${baseUrl}/api/learning-sessions/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ submaterial_id: 1 }),
  });
  assert.equal(reuse1.status, 200);
  const reuseJson = await reuse1.json();
  assert.equal(reuseJson.data.reused, true);
  assert.equal(reuseJson.data.session.id, sess1.id);

  // 3. Unauthorized access (IDOR): Student B mencoba mengakhiri sesi Student A -> 404
  const idorEnd = await fetch(`${baseUrl}/api/learning-sessions/${sess1.id}/end`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(idorEnd.status, 404);

  // 4. End session dengan percobaan manipulasi durasi dari client (999999 detik) -> diabaikan, server hitung aktual!
  const end1 = await fetch(`${baseUrl}/api/learning-sessions/${sess1.id}/end`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${stuAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ duration_seconds: 999999, duration: 999999 }),
  });
  assert.equal(end1.status, 200);
  const endedSess = (await end1.json()).data.session;
  assert.equal(endedSess.status, 'completed');
  assert.ok(endedSess.duration_seconds >= 0 && endedSess.duration_seconds < 60, 'Durasi client tidak boleh dipakai');

  // 5. Summary memisahkan material_study_minutes dan exam_study_minutes
  const sumRes = await fetch(`${baseUrl}/api/learning-sessions/summary`, {
    headers: { Authorization: `Bearer ${stuAToken}` },
  });
  assert.equal(sumRes.status, 200);
  const sumData = (await sumRes.json()).data;
  assert.equal(sumData.completed_material_sessions, 1);
  assert.equal(typeof sumData.material_study_minutes, 'number');
  assert.equal(typeof sumData.exam_study_minutes, 'number');
  assert.equal(sumData.total_study_minutes, sumData.material_study_minutes + sumData.exam_study_minutes);
});
