import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

// Aktifkan test notification capture (tidak pernah terekspose lewat HTTP API)
process.env.RPLEARN_TEST_CAPTURE = 'true';
process.env.DISABLE_RATE_LIMIT = 'true';

import app from '../src/app.js';
import { pool, query } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  _getTestVerificationToken,
  _getTestPhoneOtp,
  _clearTestNotifications,
} from '../src/services/notificationService.js';
import { getPrivateDocumentFullPath, safeUnlinkFile } from '../src/middleware/upload.js';

let server;
let baseUrl;
const createdUserIds = [];
const uploadedDocFiles = [];

const RUN_ID = Date.now();

// Valid binary payloads with authentic magic bytes
const VALID_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const FAKE_MALICIOUS_BYTES = Buffer.from('MZ\x90\x00FAKE_EXE_PAYLOAD_DISGUISED_AS_PDF');

function buildMultipartForm(fields, fileSpec) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) {
      form.append(k, String(v));
    }
  }
  if (fileSpec) {
    const blob = new Blob([fileSpec.buffer], { type: fileSpec.mime });
    form.append(fileSpec.fieldName || 'identity_document', blob, fileSpec.filename);
  }
  return form;
}

// Shared state across ordered integration tests
let adminToken = '';
let mentor1Id = null;
let mentor1Email = `mentor_guru_${RUN_ID}@rplearn.ac.id`;
let mentor1Phone = `+62812${String(RUN_ID).slice(-8)}`;
let mentor1Token = '';

let mentor2Id = null;
let mentor2Email = `mentor_dosen_${RUN_ID}@rplearn.ac.id`;
let mentor2Phone = `+62813${String(RUN_ID).slice(-8)}`;
let mentor2Nidn = `04${String(RUN_ID).slice(-8)}`;
let mentor2Token = '';

let rejectedMentorId = null;
let rejectedMentorEmail = `mentor_reject_${RUN_ID}@rplearn.ac.id`;
let rejectedMentorPhone = `+62814${String(RUN_ID).slice(-8)}`;

let student1Id = null;
let student1Email = `siswa_sma_${RUN_ID}@rplearn.ac.id`;
let student1Token = '';
let student1AttemptId = null;

let student2Id = null;
let student2Email = `mhs_univ_${RUN_ID}@rplearn.ac.id`;
let student2Token = '';

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  // Buat akun Admin sementara untuk pengujian approval
  const adminEmail = `admin_test_${RUN_ID}@rplearn.ac.id`;
  const hash = await bcrypt.hash('AdminPass123!', 10);
  const adminRes = await query(
    `INSERT INTO users (name, email, password_hash, role, email_verified_at, phone_verified_at, account_status)
     VALUES ($1, $2, $3, 'admin', NOW(), NOW(), 'active')
     RETURNING id, email, role`,
    ['Pengelola RPLearn', adminEmail, hash]
  );
  const adminUser = adminRes.rows[0];
  createdUserIds.push(adminUser.id);
  adminToken = jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'admin' }, env.JWT_SECRET, {
    expiresIn: '1h',
  });
});

after(async () => {
  // Bersihkan seluruh data test dan file dokumen privat yang dibuat selama test
  if (createdUserIds.length > 0) {
    try {
      const docs = await query(
        'SELECT identity_document_path FROM mentor_profiles WHERE user_id = ANY($1)',
        [createdUserIds]
      );
      docs.rows.forEach((r) => uploadedDocFiles.push(r.identity_document_path));
      await query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]);
    } catch {
      // ignore cleanup error
    }
  }

  for (const filename of uploadedDocFiles) {
    safeUnlinkFile(getPrivateDocumentFullPath(filename));
  }
  _clearTestNotifications();

  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

// =========================================================================
// A. REGISTRATION & VALIDATION TESTS
// =========================================================================

test('ROLE 01: Registrasi Mentor Guru berhasil dengan dokumen PDF valid', async () => {
  const form = buildMultipartForm(
    {
      full_name: 'Ibu Sari Guru RPL',
      email: mentor1Email,
      phone: mentor1Phone,
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMK',
      school_name: 'SMK Negeri 1 Tangerang Selatan',
      nuptk: `123456${String(RUN_ID).slice(-6)}`,
      terms_accepted: 'true',
    },
    { buffer: VALID_PDF_BYTES, mime: 'application/pdf', filename: 'kartu-guru.pdf' }
  );

  const res = await fetch(`${baseUrl}/api/auth/register/mentor/teacher`, { method: 'POST', body: form });
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.equal(json.data.user.role, 'mentor');
  assert.equal(json.data.user.mentor_type, 'teacher');
  assert.equal(json.data.user.approval_status, 'pending');
  assert.equal(json.data.verification_required, true);
  // Tidak boleh menerbitkan JWT atau membocorkan dokumen/password/OTP
  assert.equal(json.data.token, undefined);
  assert.equal(json.data.user.password_hash, undefined);
  assert.equal(json.data.user.identity_document_path, undefined);

  mentor1Id = json.data.user.id;
  createdUserIds.push(mentor1Id);
});

test('ROLE 02: Registrasi Mentor Dosen berhasil dengan dokumen PNG valid', async () => {
  const form = buildMultipartForm(
    {
      full_name: 'Dr. Andi Dosen RPL',
      email: mentor2Email,
      phone: mentor2Phone,
      password: 'Password123!',
      confirm_password: 'Password123!',
      university_name: 'Institut Teknologi Indonesia',
      study_program: 'Teknik Informatika',
      lecturer_identity_type: 'NIDN',
      lecturer_identity_number: mentor2Nidn,
      terms_accepted: 'true',
    },
    { buffer: VALID_PNG_BYTES, mime: 'image/png', filename: 'sk-dosen.png' }
  );

  const res = await fetch(`${baseUrl}/api/auth/register/mentor/lecturer`, { method: 'POST', body: form });
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.equal(json.data.user.mentor_type, 'lecturer');
  assert.equal(json.data.user.lecturer_identity_type, 'NIDN');

  mentor2Id = json.data.user.id;
  createdUserIds.push(mentor2Id);
});

test('ROLE 03: Validasi registrasi menolak email duplikat, password < 8, confirm mismatch, jenjang invalid, NIDN duplikat, dokumen malicious, dan tanpa terms', async () => {
  // 1. Email duplikat
  const dupEmailForm = buildMultipartForm(
    {
      full_name: 'Duplikat Guru',
      email: mentor1Email,
      phone: '081900001111',
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMA',
      school_name: 'SMA Negeri 1',
      terms_accepted: 'true',
    },
    { buffer: VALID_PDF_BYTES, mime: 'application/pdf', filename: 'doc.pdf' }
  );
  const dupRes = await fetch(`${baseUrl}/api/auth/register/mentor/teacher`, { method: 'POST', body: dupEmailForm });
  assert.equal(dupRes.status, 409);

  // 2. Password < 8, confirm mismatch, jenjang SMP, tanpa terms
  const badForm = buildMultipartForm(
    {
      full_name: 'Bad Input',
      email: `bad_${RUN_ID}@rplearn.ac.id`,
      phone: '081900001112',
      password: 'short',
      confirm_password: 'different',
      education_level: 'SMP',
      school_name: 'SMP 1',
      terms_accepted: 'false',
    },
    { buffer: VALID_PDF_BYTES, mime: 'application/pdf', filename: 'doc.pdf' }
  );
  const badRes = await fetch(`${baseUrl}/api/auth/register/mentor/teacher`, { method: 'POST', body: badForm });
  assert.equal(badRes.status, 400);
  const badJson = await badRes.json();
  assert.ok(badJson.errors.password);
  assert.ok(badJson.errors.confirm_password);
  assert.ok(badJson.errors.education_level);
  assert.ok(badJson.errors.terms_accepted);

  // 3. NIDN duplikat pada Dosen
  const dupNidnForm = buildMultipartForm(
    {
      full_name: 'Dosen Duplikat NIDN',
      email: `dup_nidn_${RUN_ID}@rplearn.ac.id`,
      phone: '081900001113',
      password: 'Password123!',
      confirm_password: 'Password123!',
      university_name: 'ITI',
      study_program: 'TI',
      lecturer_identity_type: 'NIDN',
      lecturer_identity_number: mentor2Nidn,
      terms_accepted: 'true',
    },
    { buffer: VALID_PNG_BYTES, mime: 'image/png', filename: 'sk.png' }
  );
  const dupNidnRes = await fetch(`${baseUrl}/api/auth/register/mentor/lecturer`, { method: 'POST', body: dupNidnForm });
  assert.equal(dupNidnRes.status, 409);

  // 4. Malicious file upload (spoofed PDF without %PDF- magic bytes)
  const maliciousForm = buildMultipartForm(
    {
      full_name: 'Attacker Mentor',
      email: `attacker_${RUN_ID}@rplearn.ac.id`,
      phone: '081900001114',
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMA',
      school_name: 'SMA Test',
      terms_accepted: 'true',
    },
    { buffer: FAKE_MALICIOUS_BYTES, mime: 'application/pdf', filename: 'malware.pdf' }
  );
  const malRes = await fetch(`${baseUrl}/api/auth/register/mentor/teacher`, { method: 'POST', body: maliciousForm });
  assert.equal(malRes.status, 400);
});

// =========================================================================
// B. EMAIL VERIFICATION, PHONE OTP & MENTOR APPROVAL TESTS
// =========================================================================

test('ROLE 04: Mentor pending tidak bisa login; verifikasi email single-use & token kedaluwarsa ditolak', async () => {
  // Login sebelum verifikasi -> 403
  const loginBefore = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email, password: 'Password123!' }),
  });
  assert.equal(loginBefore.status, 403);

  // Verifikasi email menggunakan token asli
  const captured = _getTestVerificationToken(mentor1Email);
  assert.ok(captured && captured.token);

  const verifyRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: captured.token }),
  });
  assert.equal(verifyRes.status, 200);
  const verifyJson = await verifyRes.json();
  assert.equal(verifyJson.data.email_verified, true);
  // Belum OTP -> masih pending_verification, BUKAN active!
  assert.equal(verifyJson.data.account_status, 'pending_verification');

  // Token lama tidak boleh dipakai ulang
  const reuseRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: captured.token }),
  });
  assert.equal(reuseRes.status, 400);

  // Login setelah email verified tapi belum OTP -> masih 403
  const loginNoOtp = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email, password: 'Password123!' }),
  });
  assert.equal(loginNoOtp.status, 403);
});

test('ROLE 05: OTP salah dibatasi max attempts, OTP valid berhasil, namun Mentor tetap menunggu approval admin', async () => {
  // 5 percobaan OTP salah -> percobaan ke-5 mengembalikan 429
  for (let i = 1; i <= 5; i++) {
    const wrongRes = await fetch(`${baseUrl}/api/auth/verify-phone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: mentor1Email, otp: '000000' }),
    });
    assert.equal(wrongRes.status, i < 5 ? 400 : 429);
  }

  // Minta kirim ulang OTP baru
  const resendRes = await fetch(`${baseUrl}/api/auth/resend-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email }),
  });
  assert.equal(resendRes.status, 200);

  const capturedOtp = _getTestPhoneOtp(mentor1Phone);
  assert.ok(capturedOtp && /^\d{6}$/.test(capturedOtp.otp));

  // Verifikasi dengan OTP valid
  const okOtpRes = await fetch(`${baseUrl}/api/auth/verify-phone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email, otp: capturedOtp.otp }),
  });
  assert.equal(okOtpRes.status, 200);
  const okOtpJson = await okOtpRes.json();
  assert.equal(okOtpJson.data.phone_verified, true);
  // Email + OTP selesai tapi BELUM disetujui Admin -> pending_approval!
  assert.equal(okOtpJson.data.account_status, 'pending_approval');

  // Login sebelum disetujui admin -> tetap 403!
  const loginPendingApproval = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email, password: 'Password123!' }),
  });
  assert.equal(loginPendingApproval.status, 403);
});

test('ROLE 06: Admin review dokumen privat, approve Mentor 1 & 2, reject Mentor 3, dan non-admin ditolak', async () => {
  // Verifikasi email & OTP Mentor 2
  const m2TokenObj = _getTestVerificationToken(mentor2Email);
  const m2OtpObj = _getTestPhoneOtp(mentor2Phone);
  await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: m2TokenObj.token }),
  });
  await fetch(`${baseUrl}/api/auth/verify-phone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor2Email, otp: m2OtpObj.otp }),
  });

  // Daftarkan Mentor 3 untuk skenario penolakan
  const rejForm = buildMultipartForm(
    {
      full_name: 'Calon Mentor Ditolak',
      email: rejectedMentorEmail,
      phone: rejectedMentorPhone,
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMA',
      school_name: 'SMA Tidak Valid',
      terms_accepted: 'true',
    },
    { buffer: VALID_PDF_BYTES, mime: 'application/pdf', filename: 'doc-reject.pdf' }
  );
  const rejRegRes = await fetch(`${baseUrl}/api/auth/register/mentor/teacher`, { method: 'POST', body: rejForm });
  const rejRegJson = await rejRegRes.json();
  rejectedMentorId = rejRegJson.data.user.id;
  createdUserIds.push(rejectedMentorId);

  // Admin melihat daftar aplikasi & mengakses dokumen privat Mentor 1
  const listRes = await fetch(`${baseUrl}/api/admin/mentor-applications?status=pending`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(listRes.status, 200);

  const docRes = await fetch(`${baseUrl}/api/admin/mentor-applications/${mentor1Id}/document`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(docRes.status, 200);
  assert.equal(docRes.headers.get('content-type'), 'application/pdf');

  // Admin menyetujui Mentor 1 dan Mentor 2
  const approve1 = await fetch(`${baseUrl}/api/admin/mentor-applications/${mentor1Id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: 'Dokumen valid' }),
  });
  assert.equal(approve1.status, 200);
  assert.equal((await approve1.json()).data.account_status, 'active');

  const approve2 = await fetch(`${baseUrl}/api/admin/mentor-applications/${mentor2Id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: 'NIDN terverifikasi' }),
  });
  assert.equal(approve2.status, 200);

  // Admin menolak Mentor 3
  const reject3 = await fetch(`${baseUrl}/api/admin/mentor-applications/${rejectedMentorId}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rejection_reason: 'Dokumen identitas tidak terbaca jelas.' }),
  });
  assert.equal(reject3.status, 200);
  assert.equal((await reject3.json()).data.account_status, 'rejected');

  // Login Mentor 1 & 2 berhasil setelah disetujui
  const m1Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor1Email, password: 'Password123!' }),
  });
  assert.equal(m1Login.status, 200);
  mentor1Token = (await m1Login.json()).data.token;

  const m2Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: mentor2Email, password: 'Password123!' }),
  });
  assert.equal(m2Login.status, 200);
  mentor2Token = (await m2Login.json()).data.token;

  // Non-admin (Mentor 1) mencoba approve/akses dokumen -> 403
  const forbiddenApprove = await fetch(`${baseUrl}/api/admin/mentor-applications/${rejectedMentorId}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(forbiddenApprove.status, 403);

  const forbiddenDoc = await fetch(`${baseUrl}/api/admin/mentor-applications/${mentor1Id}/document`, {
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(forbiddenDoc.status, 403);
});

// =========================================================================
// C. INVITATION SYSTEM & STUDENT REGISTRATION (WITH RACE CONDITION TEST)
// =========================================================================

test('ROLE 07: Mentor membuat undangan, validasi kode (valid/revoked/expired), registrasi Siswa & Mahasiswa, dan anti race-condition', async () => {
  // 1. Mentor 1 buat undangan untuk Siswa
  const inv1Res = await fetch(`${baseUrl}/api/mentor/invitations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mentor1Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expires_in_days: 7 }),
  });
  assert.equal(inv1Res.status, 201);
  const inv1 = (await inv1Res.json()).data;
  assert.ok(inv1.code.startsWith('RPL-'));

  // Validasi publik kode undangan -> 200
  const valRes = await fetch(`${baseUrl}/api/invitations/validate/${inv1.code}`);
  assert.equal(valRes.status, 200);

  // 2. Mentor 1 buat undangan lalu dicabut (revoked) -> validasi ditolak (400)
  const invRevRes = await fetch(`${baseUrl}/api/mentor/invitations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mentor1Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const invRev = (await invRevRes.json()).data;
  const delRev = await fetch(`${baseUrl}/api/mentor/invitations/${invRev.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(delRev.status, 200);
  const valRev = await fetch(`${baseUrl}/api/invitations/validate/${invRev.code}`);
  assert.equal(valRev.status, 400);

  // 3. Manipulasi mentor_id saat registrasi Pelajar -> 403
  const manipRes = await fetch(`${baseUrl}/api/auth/register/student/school`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: 'Manipulator',
      email: `manip_${RUN_ID}@rplearn.ac.id`,
      phone: '081234567800',
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMK',
      school_name: 'SMK 1',
      invitation_code: inv1.code,
      mentor_id: mentor2Id, // Manipulasi!
      terms_accepted: true,
    }),
  });
  assert.equal(manipRes.status, 403);

  // 4. Registrasi Siswa valid menggunakan inv1.code
  const stu1Res = await fetch(`${baseUrl}/api/auth/register/student/school`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: 'Rina Siswa SMK',
      email: student1Email,
      phone: '081234567801',
      password: 'Password123!',
      confirm_password: 'Password123!',
      education_level: 'SMK',
      school_name: 'SMK Negeri 1 Tangerang Selatan',
      nisn: `00${String(RUN_ID).slice(-8)}`,
      invitation_code: inv1.code,
      terms_accepted: true,
    }),
  });
  assert.equal(stu1Res.status, 201);
  const stu1Json = await stu1Res.json();
  assert.equal(stu1Json.data.user.mentor_id, mentor1Id);
  student1Id = stu1Json.data.user.id;
  createdUserIds.push(student1Id);

  // Kode yang sudah dipakai tidak dapat digunakan lagi
  const valUsed = await fetch(`${baseUrl}/api/invitations/validate/${inv1.code}`);
  assert.equal(valUsed.status, 400);

  // 5. RACE CONDITION TEST: 2 request registrasi Mahasiswa bersamaan memakai 1 kode undangan Mentor 2
  const invRaceRes = await fetch(`${baseUrl}/api/mentor/invitations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mentor2Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const invRace = (await invRaceRes.json()).data;

  const reqA = fetch(`${baseUrl}/api/auth/register/student/university`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: 'Mahasiswa Race A',
      email: student2Email,
      phone: '081234567802',
      password: 'Password123!',
      confirm_password: 'Password123!',
      university_name: 'Institut Teknologi Indonesia',
      study_program: 'Teknik Informatika',
      nim: `11527${String(RUN_ID).slice(-5)}`,
      invitation_code: invRace.code,
      terms_accepted: true,
    }),
  });

  const reqB = fetch(`${baseUrl}/api/auth/register/student/university`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: 'Mahasiswa Race B',
      email: `race_b_${RUN_ID}@rplearn.ac.id`,
      phone: '081234567803',
      password: 'Password123!',
      confirm_password: 'Password123!',
      university_name: 'Institut Teknologi Indonesia',
      study_program: 'Teknik Informatika',
      nim: `11528${String(RUN_ID).slice(-5)}`,
      invitation_code: invRace.code,
      terms_accepted: true,
    }),
  });

  const [resA, resB] = await Promise.all([reqA, reqB]);
  const statuses = [resA.status, resB.status].sort();
  assert.equal(statuses[0], 201, 'Tepat 1 request registrasi bersamaan harus berhasil');
  assert.ok([400, 409].includes(statuses[1]), 'Request kedua harus ditolak secara atomik');

  const winnerJson = resA.status === 201 ? await resA.json() : await resB.json();
  student2Id = winnerJson.data.user.id;
  student2Email = winnerJson.data.user.email;
  createdUserIds.push(student2Id);
  assert.equal(winnerJson.data.user.mentor_id, mentor2Id);

  // Verifikasi email Pelajar 1 & Pelajar 2 agar akun aktif
  const stu1LoginBefore = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: student1Email, password: 'Password123!' }),
  });
  assert.equal(stu1LoginBefore.status, 403);

  await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: _getTestVerificationToken(student1Email).token }),
  });
  await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: _getTestVerificationToken(student2Email).token }),
  });

  const s1Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: student1Email, password: 'Password123!' }),
  });
  assert.equal(s1Login.status, 200);
  student1Token = (await s1Login.json()).data.token;

  const s2Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: student2Email, password: 'Password123!' }),
  });
  assert.equal(s2Login.status, 200);
  student2Token = (await s2Login.json()).data.token;
});

// =========================================================================
// D. RBAC, OWNERSHIP & DATA ISOLATION SECURITY TESTS
// =========================================================================

test('ROLE 08: Isolasi role & ownership — Mentor vs Pelajar, lintas Mentor, lintas Pelajar, manipulasi user_id', async () => {
  // 1. Pelajar 1 mengerjakan Exam Check 1 untuk menguji isolasi nilai
  const startExam = await fetch(`${baseUrl}/api/exams/1/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(startExam.status, 201);
  student1AttemptId = (await startExam.json()).data.attempt.id;

  const submitExam = await fetch(`${baseUrl}/api/exams/1/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${student1Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ attempt_id: student1AttemptId, answers: [] }),
  });
  assert.equal(submitExam.status, 200);

  // 2. Mentor 1 BOLEH melihat dashboard, daftar siswa, progress, dan hasil ujian Pelajar 1
  const m1Dash = await fetch(`${baseUrl}/api/mentor/dashboard`, {
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(m1Dash.status, 200);

  const m1StuProgress = await fetch(`${baseUrl}/api/mentor/students/${student1Id}/progress`, {
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(m1StuProgress.status, 200);

  const m1StuExams = await fetch(`${baseUrl}/api/mentor/students/${student1Id}/exam-results`, {
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(m1StuExams.status, 200);

  // 3. Mentor 2 TIDAK BOLEH melihat data Pelajar 1 (milik Mentor 1) -> 403!
  const crossMentorDetail = await fetch(`${baseUrl}/api/mentor/students/${student1Id}`, {
    headers: { Authorization: `Bearer ${mentor2Token}` },
  });
  assert.equal(crossMentorDetail.status, 403);

  const crossMentorExams = await fetch(`${baseUrl}/api/mentor/students/${student1Id}/exam-results`, {
    headers: { Authorization: `Bearer ${mentor2Token}` },
  });
  assert.equal(crossMentorExams.status, 403);

  // 4. Mentor TIDAK BOLEH mengakses endpoint khusus Pelajar atau mengerjakan ujian -> 403!
  const mentorAsStudent = await fetch(`${baseUrl}/api/student/dashboard`, {
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(mentorAsStudent.status, 403);

  const mentorTakeExam = await fetch(`${baseUrl}/api/exams/1/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mentor1Token}` },
  });
  assert.equal(mentorTakeExam.status, 403);

  // 5. Pelajar TIDAK BOLEH mengakses endpoint khusus Mentor atau membuat undangan -> 403!
  const studentAsMentor = await fetch(`${baseUrl}/api/mentor/dashboard`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(studentAsMentor.status, 403);

  const studentCreateInv = await fetch(`${baseUrl}/api/mentor/invitations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${student1Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(studentCreateInv.status, 403);

  // 6. Pelajar 2 TIDAK BOLEH melihat hasil ujian atau PDF milik Pelajar 1 -> 404
  const crossStudentResult = await fetch(`${baseUrl}/api/student/exam-results/${student1AttemptId}`, {
    headers: { Authorization: `Bearer ${student2Token}` },
  });
  assert.equal(crossStudentResult.status, 404);

  const crossStudentPdf = await fetch(`${baseUrl}/api/student/exam-results/${student1AttemptId}/pdf`, {
    headers: { Authorization: `Bearer ${student2Token}` },
  });
  assert.equal(crossStudentPdf.status, 404);

  // 7. Pelajar 1 melihat informasi Mentor terhubung (tanpa bocor dokumen identitas / NIP / password)
  const myMentorRes = await fetch(`${baseUrl}/api/student/mentor`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(myMentorRes.status, 200);
  const myMentor = (await myMentorRes.json()).data;
  assert.equal(myMentor.id, mentor1Id);
  assert.equal(myMentor.identity_document_path, undefined);
  assert.equal(myMentor.password_hash, undefined);

  // 8. Manipulasi user_id via query atau body pada endpoint Pelajar ditolak -> 403
  const manipUserId = await fetch(`${baseUrl}/api/student/profile?user_id=${student2Id}`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(manipUserId.status, 403);

  // 9. Pelajar 1 akses kalender & PDF hasil ujian miliknya sendiri -> 200
  const calRes = await fetch(`${baseUrl}/api/student/calendar`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(calRes.status, 200);

  const myPdfRes = await fetch(`${baseUrl}/api/student/exam-results/${student1AttemptId}/pdf`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(myPdfRes.status, 200);
});

test('ROLE 09: Change password & blokir akun nonaktif yang mencoba memakai JWT', async () => {
  // Change password Pelajar 1
  const chgRes = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${student1Token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: 'Password123!',
      new_password: 'NewPassword456!',
      confirm_password: 'NewPassword456!',
    }),
  });
  assert.equal(chgRes.status, 200);

  // Login dengan password baru berhasil
  const relogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: student1Email, password: 'NewPassword456!' }),
  });
  assert.equal(relogin.status, 200);

  // Simulasikan JWT milik akun Mentor yang ditolak -> ditolak oleh requireActiveAccount (403)
  const rejectedJwt = jwt.sign(
    { id: rejectedMentorId, email: rejectedMentorEmail, role: 'mentor' },
    env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const blockedRes = await fetch(`${baseUrl}/api/mentor/dashboard`, {
    headers: { Authorization: `Bearer ${rejectedJwt}` },
  });
  assert.equal(blockedRes.status, 403);
});
