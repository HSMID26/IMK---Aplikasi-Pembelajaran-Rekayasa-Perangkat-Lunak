import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.RPLEARN_TEST_CAPTURE = 'true';
process.env.DISABLE_RATE_LIMIT = 'true';

import app from '../src/app.js';
import { pool, query } from '../src/config/db.js';
import {
  _getTestPasswordResetToken,
  _clearTestNotifications,
} from '../src/services/notificationService.js';

let server;
let baseUrl;
const createdUserIds = [];

const RUN_ID = Date.now();
let userAId = null;
let userAEmail = `figma_audit_a_${RUN_ID}@rplearn.ac.id`;
let userAToken = '';

let userBId = null;
let userBEmail = `figma_audit_b_${RUN_ID}@rplearn.ac.id`;
let userBToken = '';

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  // Buat dua akun student aktif untuk pengujian fitur Figma & IDOR
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Pelajar Audit A', email: userAEmail, password: 'Password123!' }),
  });
  const jsonA = await regA.json();
  userAId = jsonA.data.user.id;
  userAToken = jsonA.data.token;
  createdUserIds.push(userAId);

  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Pelajar Audit B', email: userBEmail, password: 'Password123!' }),
  });
  const jsonB = await regB.json();
  userBId = jsonB.data.user.id;
  userBToken = jsonB.data.token;
  createdUserIds.push(userBId);
});

after(async () => {
  if (createdUserIds.length > 0) {
    try {
      await query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    } catch {
      // ignore
    }
  }
  _clearTestNotifications();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('FIGMA 01: Forgot Password & Reset Password (anti-enumeration & single-use token)', async () => {
  // 1. Email tidak terdaftar tetap mengembalikan 200 generik (anti-enumeration)
  const ghostRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `ghost_${RUN_ID}@rplearn.ac.id` }),
  });
  assert.equal(ghostRes.status, 200);

  // 2. Email terdaftar memicu pembuatan token reset
  const reqReset = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userAEmail }),
  });
  assert.equal(reqReset.status, 200);

  const captured = _getTestPasswordResetToken(userAEmail);
  assert.ok(captured && captured.token);

  // 3. Reset password dengan token valid
  const doReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: captured.token,
      new_password: 'ResetPassword789!',
      confirm_password: 'ResetPassword789!',
    }),
  });
  assert.equal(doReset.status, 200);

  // 4. Token lama tidak boleh digunakan ulang
  const reuse = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: captured.token,
      new_password: 'AnotherPassword123!',
      confirm_password: 'AnotherPassword123!',
    }),
  });
  assert.equal(reuse.status, 400);

  // 5. Login menggunakan password baru berhasil
  const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userAEmail, password: 'ResetPassword789!' }),
  });
  assert.equal(loginNew.status, 200);
  userAToken = (await loginNew.json()).data.token;
});

test('FIGMA 02: Global Search (Top Bar) & SQL Injection protection', async () => {
  // Keyword valid
  const searchRes = await fetch(`${baseUrl}/api/search?q=Software`);
  assert.equal(searchRes.status, 200);
  const json = await searchRes.json();
  assert.equal(json.success, true);
  assert.ok(json.data.submaterials.length > 0 || json.data.meetings.length > 0);

  // SQL Injection attempt aman dan tidak error 500
  const sqliRes = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent("' OR '1'='1' --")}`);
  assert.equal(sqliRes.status, 200);
  const sqliJson = await sqliRes.json();
  assert.equal(sqliJson.data.meetings.length, 0);
  assert.equal(sqliJson.data.submaterials.length, 0);
});

test('FIGMA 03: Notifications (Bell Icon) & IDOR ownership protection', async () => {
  const ins = await query(
    `INSERT INTO notifications (user_id, type, title, message)
     VALUES ($1, 'exam', 'Ujian Tersedia', 'Exam Check Modul 1 siap dikerjakan.'),
            ($1, 'material', 'Materi Baru', 'Lanjutkan pembelajaran Modul 2.')
     RETURNING id`,
    [userAId]
  );
  const notif1Id = ins.rows[0].id;

  // User A melihat 2 notifikasi unread
  const listA = await fetch(`${baseUrl}/api/notifications`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(listA.status, 200);
  const listAJson = await listA.json();
  assert.equal(listAJson.unread_count, 2);

  // IDOR test: User B mencoba menandai notifikasi User A -> 404
  const idorRead = await fetch(`${baseUrl}/api/notifications/${notif1Id}/read`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${userBToken}` },
  });
  assert.equal(idorRead.status, 404);

  // User A menandai 1 notifikasi read -> sisa unread 1
  const readOne = await fetch(`${baseUrl}/api/notifications/${notif1Id}/read`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(readOne.status, 200);

  // User A menandai semua read -> unread_count = 0
  const readAll = await fetch(`${baseUrl}/api/notifications/read-all`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(readAll.status, 200);

  const listAfter = await fetch(`${baseUrl}/api/notifications`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal((await listAfter.json()).unread_count, 0);
});

test('FIGMA 04: Security Fix (no answer leak on in_progress attempt), Exam Overview status, & Dashboard study minutes', async () => {
  // 1. Start exam (in_progress)
  const startRes = await fetch(`${baseUrl}/api/exams/1/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(startRes.status, 201);
  const attemptId = (await startRes.json()).data.attempt.id;

  // 2. Ambil soal pertama & simpan draft
  const qRes = await fetch(`${baseUrl}/api/exams/1/questions`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  const firstQ = (await qRes.json()).data[0];

  await fetch(`${baseUrl}/api/attempts/${attemptId}/answers/${firstQ.id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ selected_option_id: firstQ.options[0].id }),
  });

  // 3. SECURITY CHECK: GET attempt saat masih in_progress TIDAK BOLEH membocorkan kunci jawaban!
  const inProgDetail = await fetch(`${baseUrl}/api/exams/attempts/${attemptId}`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(inProgDetail.status, 200);
  const inProgJson = await inProgDetail.json();
  assert.equal(inProgJson.data.attempt.status, 'in_progress');
  assert.equal(inProgJson.data.evaluations.length, 0);
  assert.equal(inProgJson.data.saved_answers.length, 1);
  assert.equal(inProgJson.data.saved_answers[0].correct_option_id, undefined);
  assert.equal(inProgJson.data.saved_answers[0].explanation, undefined);

  // 4. Exam Overview (GET /api/exams dengan JWT) menampilkan user_status & summary
  const overviewInProg = await fetch(`${baseUrl}/api/exams`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(overviewInProg.status, 200);
  const overviewJson = await overviewInProg.json();
  assert.ok(overviewJson.summary);
  assert.ok(overviewJson.summary.in_progress_count >= 1);
  const exam1 = overviewJson.data.find((e) => e.id === 1);
  assert.equal(exam1.user_status, 'in_progress');

  // 5. Submit exam & cek Dashboard total_study_minutes
  const submitRes = await fetch(`${baseUrl}/api/exams/1/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ attempt_id: attemptId }),
  });
  assert.equal(submitRes.status, 200);

  const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dashJson = await dashRes.json();
  assert.equal(typeof dashJson.data.learning_progress.total_study_minutes, 'number');
  assert.ok(dashJson.data.learning_progress.total_study_minutes >= 0);
});
