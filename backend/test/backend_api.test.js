import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { pool, query } from '../src/config/db.js';

let server;
let baseUrl;
let authToken = '';
let testUserId = null;
let testAttemptId = null;
let testQuestionId = null;
let testOptionId = null;
let testConversationId = null;

before(async () => {
  // Start server on an ephemeral port (port 0)
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  // Clean up test user and dependencies
  if (testUserId) {
    try {
      await query('DELETE FROM users WHERE id = $1', [testUserId]);
    } catch {
      // Ignore cleanup error
    }
  }

  // Close server and database pool
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('API 01: Health check endpoint', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'rplearn-backend');
});

test('API 02: Register new student (HTA Task 1)', async () => {
  const uniqueEmail = `test_student_${Date.now()}@rplearn.ac.id`;
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Budi Mahasiswa RPL',
      email: uniqueEmail,
      password: 'Password123!',
      confirmPassword: 'Password123!',
    }),
  });

  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.data.token, 'Token JWT harus dikembalikan');
  assert.equal(json.data.user.email, uniqueEmail);

  authToken = json.data.token;
  testUserId = json.data.user.id;
});

test('API 03: Login student (HTA Task 2)', async () => {
  const userRow = await query('SELECT email FROM users WHERE id = $1', [testUserId]);
  const email = userRow.rows[0].email;

  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'Password123!',
    }),
  });

  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.data.token);
  authToken = json.data.token;
});

test('API 04: Profile retrieval and update', async () => {
  // GET /api/auth/me
  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.data.id, testUserId);

  // PUT /api/auth/profile
  const updateRes = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Budi Mahasiswa RPL Updated',
      study_start_date: '2026-09-01',
      study_end_date: '2027-01-30',
    }),
  });
  assert.equal(updateRes.status, 200);
  const updateJson = await updateRes.json();
  assert.equal(updateJson.data.name, 'Budi Mahasiswa RPL Updated');
});

test('API 05: Dashboard summary data (Mockup 4)', async () => {
  const res = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.data.learning_progress);
  assert.ok(json.data.exam_summary);
  assert.ok(Array.isArray(json.data.recent_modules));
});

test('API 06: Meetings & Materials retrieval (HTA Task 3)', async () => {
  // GET /api/meetings
  const meetingsRes = await fetch(`${baseUrl}/api/meetings`);
  assert.equal(meetingsRes.status, 200);
  const meetingsJson = await meetingsRes.json();
  assert.equal(meetingsJson.data.length, 12, 'Harus 12 modul pertemuan');

  // GET /api/meetings/1
  const m1Res = await fetch(`${baseUrl}/api/meetings/1`);
  assert.equal(m1Res.status, 200);
  const m1Json = await m1Res.json();
  assert.equal(m1Json.data.meeting.meeting_number, 1);
  assert.ok(m1Json.data.submaterials.length > 0);

  // GET /api/submaterials/:id
  const subId = m1Json.data.submaterials[0].id;
  const subRes = await fetch(`${baseUrl}/api/submaterials/${subId}`);
  assert.equal(subRes.status, 200);
  const subJson = await subRes.json();
  assert.equal(subJson.data.id, subId);
});

test('API 07: Track learning progress for submaterials', async () => {
  // POST /api/progress
  const progressRes = await fetch(`${baseUrl}/api/progress`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ submaterial_id: 1 }),
  });
  assert.equal(progressRes.status, 200);
  const progressJson = await progressRes.json();
  assert.equal(progressJson.success, true);

  // GET /api/progress/summary
  const summaryRes = await fetch(`${baseUrl}/api/progress/summary`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(summaryRes.status, 200);
  const summaryJson = await summaryRes.json();
  assert.ok(summaryJson.data.completed_submaterials >= 1);
});

test('API 08: Exams list, details & safe questions (HTA Task 4)', async () => {
  // GET /api/exams
  const examsRes = await fetch(`${baseUrl}/api/exams`);
  assert.equal(examsRes.status, 200);
  const examsJson = await examsRes.json();
  assert.ok(examsJson.data.length >= 13, 'Minimal 12 modul exam + 1 final exam');

  // GET /api/exams/1/questions
  const qRes = await fetch(`${baseUrl}/api/exams/1/questions`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(qRes.status, 200);
  const qJson = await qRes.json();
  assert.ok(qJson.data.length > 0);

  // Keamanan: pastikan kunci jawaban TIDAK bocor ke frontend!
  const firstQ = qJson.data[0];
  testQuestionId = firstQ.id;
  assert.equal(firstQ.is_correct, undefined);
  assert.equal(firstQ.explanation, undefined);
  assert.ok(firstQ.options.length >= 2);
  assert.equal(firstQ.options[0].is_correct, undefined);
  testOptionId = firstQ.options[0].id;
});

test('API 09: Start Exam, Save Draft, and Submit (HTA Task 4)', async () => {
  // Start Exam
  const startRes = await fetch(`${baseUrl}/api/exams/1/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(startRes.status, 201);
  const startJson = await startRes.json();
  testAttemptId = startJson.data.attempt.id;
  assert.equal(startJson.data.attempt.status, 'in_progress');

  // Save draft answer for question 1 (Prev/Next navigation)
  const draftRes = await fetch(
    `${baseUrl}/api/attempts/${testAttemptId}/answers/${testQuestionId}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ selected_option_id: testOptionId }),
    }
  );
  assert.equal(draftRes.status, 200);
  const draftJson = await draftRes.json();
  assert.equal(draftJson.success, true);

  // Submit Exam
  const submitRes = await fetch(`${baseUrl}/api/exams/1/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      attempt_id: testAttemptId,
      answers: [{ question_id: testQuestionId, selected_option_id: testOptionId }],
    }),
  });
  assert.equal(submitRes.status, 200);
  const submitJson = await submitRes.json();
  assert.equal(submitJson.success, true);
  assert.equal(submitJson.data.attempt.status, 'completed');
  assert.ok(typeof submitJson.data.score === 'number');
  assert.ok(Array.isArray(submitJson.data.evaluations));
});

test('API 10: Final Exam shortcuts and Results Transcript PDF data', async () => {
  // GET /api/final-exam
  const feRes = await fetch(`${baseUrl}/api/final-exam`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(feRes.status, 200);
  const feJson = await feRes.json();
  assert.equal(feJson.data.type, 'final_exam');

  // GET /api/results (Exam history)
  const resultsRes = await fetch(`${baseUrl}/api/results`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(resultsRes.status, 200);
  const resultsJson = await resultsRes.json();
  assert.ok(resultsJson.data.length >= 1);

  // GET /api/results/export/pdf-data (Data transkrip nilai PDF)
  const pdfRes = await fetch(`${baseUrl}/api/results/export/pdf-data`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(pdfRes.status, 200);
  const pdfJson = await pdfRes.json();
  assert.equal(pdfJson.success, true);
  assert.ok(pdfJson.data.student);
  assert.equal(pdfJson.data.modules.length, 12);
  assert.ok(pdfJson.data.statistics);
});

test('API 11: AI Chatbot conversation and message flow (HTA Task 5)', async () => {
  // Create Conversation
  const convRes = await fetch(`${baseUrl}/api/chat/conversations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: 'Diskusi Software Architecture' }),
  });
  assert.equal(convRes.status, 201);
  const convJson = await convRes.json();
  testConversationId = convJson.data.id;

  // Send Message inside Conversation
  const msgRes = await fetch(`${baseUrl}/api/chat/conversations/${testConversationId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: 'Bagaimana cara memilih SDLC yang tepat untuk proyek web?' }),
  });
  assert.equal(msgRes.status, 200);
  const msgJson = await msgRes.json();
  assert.equal(msgJson.success, true);
  assert.ok(msgJson.data.bot_response.message);

  // Get Conversation History
  const histRes = await fetch(`${baseUrl}/api/chat/conversations/${testConversationId}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(histRes.status, 200);
  const histJson = await histRes.json();
  assert.equal(histJson.data.messages.length, 2); // 1 user + 1 bot

  // Delete Conversation
  const delRes = await fetch(`${baseUrl}/api/chat/conversations/${testConversationId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(delRes.status, 200);
});
