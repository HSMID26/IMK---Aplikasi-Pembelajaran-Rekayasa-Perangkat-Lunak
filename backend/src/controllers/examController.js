import { query } from '../config/db.js';
import { notifyExamCompleted } from '../services/notificationEventService.js';

/**
 * Mengambil daftar seluruh ujian (Exam Check 1–12 dan Final Exam)
 */
export async function getExams(req, res, next) {
  try {
    const userId = req.user?.id || null;

    const result = await query(
      `SELECT 
         e.id, 
         e.type, 
         e.meeting_id, 
         e.title, 
         e.description, 
         e.duration_minutes, 
         e.passing_score,
         m.meeting_number,
         COUNT(q.id)::int AS total_questions
       FROM exams e
       LEFT JOIN meetings m ON m.id = e.meeting_id
       LEFT JOIN exam_questions q ON q.exam_id = e.id
       GROUP BY e.id, e.type, e.meeting_id, e.title, e.description, e.duration_minutes, e.passing_score, m.meeting_number
       ORDER BY 
         CASE WHEN e.type = 'final_exam' THEN 99 ELSE m.meeting_number END ASC;`
    );

    let examsData = result.rows;
    let summary = null;

    // Jika user login, perkaya dengan status & nilai terbaik untuk Figma Exam Overview
    if (userId) {
      const attemptsRes = await query(
        `SELECT exam_id,
                MAX(score) FILTER (WHERE status = 'completed') AS best_score,
                BOOL_OR(status = 'completed') AS has_completed,
                BOOL_OR(status = 'in_progress') AS has_in_progress,
                MAX(id) FILTER (WHERE status = 'completed') AS last_completed_attempt_id
         FROM exam_attempts
         WHERE user_id = $1
         GROUP BY exam_id`,
        [userId]
      );

      const attemptMap = new Map();
      attemptsRes.rows.forEach((r) => attemptMap.set(r.exam_id, r));

      let completedCount = 0;
      let inProgressCount = 0;
      let notStartedCount = 0;

      examsData = result.rows.map((exam) => {
        const stats = attemptMap.get(exam.id);
        let userStatus = 'available';
        if (stats?.has_completed) {
          userStatus = 'completed';
          completedCount++;
        } else if (stats?.has_in_progress) {
          userStatus = 'in_progress';
          inProgressCount++;
        } else {
          notStartedCount++;
        }

        return {
          ...exam,
          user_status: userStatus,
          best_score: stats?.best_score != null ? parseFloat(stats.best_score) : null,
          last_attempt_id: stats?.last_completed_attempt_id || null,
        };
      });

      summary = {
        total_exams: result.rowCount,
        completed_count: completedCount,
        in_progress_count: inProgressCount,
        not_started_count: notStartedCount,
      };
    }

    res.status(200).json({
      success: true,
      status: 'success',
      count: result.rowCount,
      ...(summary ? { summary } : {}),
      data: examsData,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil informasi detail ujian tertentu
 */
export async function getExamById(req, res, next) {
  try {
    const examId = parseInt(req.params.id, 10);

    const examResult = await query(
      `SELECT 
         e.id, 
         e.type, 
         e.meeting_id, 
         e.title, 
         e.description, 
         e.duration_minutes, 
         e.passing_score,
         m.meeting_number,
         m.title AS meeting_title
       FROM exams e
       LEFT JOIN meetings m ON m.id = e.meeting_id
       WHERE e.id = $1`,
      [examId]
    );

    if (examResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Ujian tidak ditemukan.',
      });
    }

    const countResult = await query(
      'SELECT COUNT(*)::int AS total_questions FROM exam_questions WHERE exam_id = $1',
      [examId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...examResult.rows[0],
        total_questions: countResult.rows[0].total_questions,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil informasi Final Exam secara langsung
 */
export async function getFinalExam(req, res, next) {
  try {
    const examResult = await query(
      `SELECT 
         e.id, 
         e.type, 
         e.title, 
         e.description, 
         e.duration_minutes, 
         e.passing_score,
         COUNT(q.id)::int AS total_questions
       FROM exams e
       LEFT JOIN exam_questions q ON q.exam_id = e.id
       WHERE e.type = 'final_exam'
       GROUP BY e.id, e.type, e.title, e.description, e.duration_minutes, e.passing_score
       LIMIT 1`
    );

    if (examResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Final Exam belum dikonfigurasi.',
      });
    }

    const finalExam = examResult.rows[0];

    // Jika user login, sertakan riwayat pengerjaan terakhir
    let userAttempt = null;
    if (req.user && req.user.id) {
      const attemptRes = await query(
        `SELECT id, status, score, total_questions, correct_answers, submitted_at
         FROM exam_attempts
         WHERE user_id = $1 AND exam_id = $2
         ORDER BY started_at DESC LIMIT 1`,
        [req.user.id, finalExam.id]
      );
      if (attemptRes.rows.length > 0) {
        userAttempt = attemptRes.rows[0];
      }
    }

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...finalExam,
        user_attempt: userAttempt,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil daftar soal ujian untuk dikerjakan mahasiswa.
 * KEAMANAN: is_correct dan explanation TIDAK DIKIRIM ke frontend sebelum ujian diselesaikan!
 */
export async function getExamQuestions(req, res, next) {
  try {
    const examId = parseInt(req.params.id, 10);

    // Ambil soal
    const questionsResult = await query(
      `SELECT id, question_order, question_text 
       FROM exam_questions 
       WHERE exam_id = $1 
       ORDER BY question_order ASC`,
      [examId]
    );

    if (questionsResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Belum ada soal untuk ujian ini.',
      });
    }

    // Ambil pilihan jawaban (hanya ID, option_key, option_text, TANPA is_correct)
    const questionIds = questionsResult.rows.map((q) => q.id);
    const optionsResult = await query(
      `SELECT id, question_id, option_key, option_text 
       FROM question_options 
       WHERE question_id = ANY($1) 
       ORDER BY question_id ASC, option_key ASC`,
      [questionIds]
    );

    const optionsByQuestion = {};
    optionsResult.rows.forEach((opt) => {
      if (!optionsByQuestion[opt.question_id]) {
        optionsByQuestion[opt.question_id] = [];
      }
      optionsByQuestion[opt.question_id].push({
        id: opt.id,
        option_key: opt.option_key,
        option_text: opt.option_text,
      });
    });

    const questionsWithSafeOptions = questionsResult.rows.map((q) => ({
      ...q,
      options: optionsByQuestion[q.id] || [],
    }));

    res.status(200).json({
      success: true,
      status: 'success',
      total_questions: questionsWithSafeOptions.length,
      data: questionsWithSafeOptions,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Memulai sesi pengerjaan ujian (Start Attempt)
 */
export async function startExam(req, res, next) {
  try {
    const examId = parseInt(req.params.id, 10);
    const userId = req.user.id;

    // Pastikan ujian ada
    const examCheck = await query(
      'SELECT id, title, duration_minutes, passing_score FROM exams WHERE id = $1',
      [examId]
    );
    if (examCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Ujian tidak ditemukan.',
      });
    }

    // Hitung total soal
    const countResult = await query(
      'SELECT COUNT(*)::int AS count FROM exam_questions WHERE exam_id = $1',
      [examId]
    );

    const insertResult = await query(
      `INSERT INTO exam_attempts (user_id, exam_id, status, total_questions, started_at)
       VALUES ($1, $2, 'in_progress', $3, NOW())
       RETURNING id, user_id, exam_id, status, total_questions, started_at`,
      [userId, examId, countResult.rows[0].count]
    );

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Sesi ujian berhasil dimulai.',
      data: {
        attempt: insertResult.rows[0],
        exam: examCheck.rows[0],
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Memulai sesi pengerjaan Final Exam secara langsung
 */
export async function startFinalExam(req, res, next) {
  try {
    const finalExamRes = await query(
      "SELECT id FROM exams WHERE type = 'final_exam' LIMIT 1"
    );
    if (finalExamRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Final Exam belum tersedia.',
      });
    }

    req.params.id = finalExamRes.rows[0].id;
    return startExam(req, res, next);
  } catch (err) {
    next(err);
  }
}

/**
 * Menyimpan draft pilihan jawaban sementara saat navigasi soal (Next/Prev)
 * Endpoint: PUT /api/attempts/:attemptId/answers/:questionId
 */
export async function saveDraftAnswer(req, res, next) {
  try {
    const attemptId = parseInt(req.params.attemptId, 10);
    const questionId = parseInt(req.params.questionId, 10);
    const userId = req.user.id;
    const { selected_option_id } = req.body;

    // 1. Verifikasi attempt milik user & masih in_progress
    const attemptRes = await query(
      'SELECT id, exam_id, status FROM exam_attempts WHERE id = $1 AND user_id = $2',
      [attemptId, userId]
    );

    if (attemptRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Sesi ujian tidak ditemukan atau bukan milik Anda.',
      });
    }

    if (attemptRes.rows[0].status === 'completed') {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Sesi ujian ini telah diselesaikan, jawaban tidak dapat diubah.',
      });
    }

    // 2. Simpan atau perbarui jawaban sementara di tabel exam_attempt_answers
    const upsertRes = await query(
      `INSERT INTO exam_attempt_answers (attempt_id, question_id, selected_option_id, answered_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (attempt_id, question_id)
       DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id, answered_at = NOW()
       RETURNING id, attempt_id, question_id, selected_option_id, answered_at`,
      [attemptId, questionId, selected_option_id || null]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Jawaban sementara berhasil disimpan.',
      data: upsertRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Menyelesaikan ujian dan menghitung nilai di backend (Finish & Submit Exam)
 */
export async function submitExam(req, res, next) {
  try {
    const examId = req.params.id ? parseInt(req.params.id, 10) : null;
    const userId = req.user.id;
    const attemptId = req.body.attempt_id
      ? parseInt(req.body.attempt_id, 10)
      : req.params.attemptId
      ? parseInt(req.params.attemptId, 10)
      : null;
    const answers = req.body.answers; // array of { question_id, selected_option_id } (optional jika sudah disimpan via draft)

    if (!attemptId) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID sesi pengerjaan (attempt_id) wajib disertakan.',
      });
    }

    // 1. Verifikasi kepemilikan sesi pengerjaan
    const attemptCheck = await query(
      `SELECT a.id, a.exam_id, a.status, a.started_at, e.duration_minutes, e.passing_score, e.title
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, userId]
    );

    if (attemptCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Sesi pengerjaan tidak ditemukan atau bukan milik Anda.',
      });
    }

    const currentAttempt = attemptCheck.rows[0];
    const actualExamId = currentAttempt.exam_id;

    if (currentAttempt.status === 'completed') {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Sesi ujian ini sudah pernah diselesaikan sebelumnya.',
      });
    }

    // 2. Cek apakah ada batasan waktu ujian
    const startedAt = new Date(currentAttempt.started_at).getTime();
    const durationMs = currentAttempt.duration_minutes * 60 * 1000;
    const isTimeout = durationMs > 0 && Date.now() > startedAt + durationMs + 300000; // toleransi 5 menit

    // 3. Ambil seluruh kunci jawaban resmi dari database untuk ujian ini
    const officialQuestions = await query(
      `SELECT 
         q.id AS question_id, 
         q.question_text, 
         q.explanation,
         o.id AS correct_option_id,
         o.option_key AS correct_key,
         o.option_text AS correct_text
       FROM exam_questions q
       JOIN question_options o ON o.question_id = q.id AND o.is_correct = true
       WHERE q.exam_id = $1`,
      [actualExamId]
    );

    const questionMap = new Map();
    officialQuestions.rows.forEach((q) => questionMap.set(q.question_id, q));

    const totalQuestions = officialQuestions.rows.length;
    let correctCount = 0;
    const evaluations = [];

    // Map jawaban mahasiswa dari body ATAU dari draft yang tersimpan di database
    const studentAnswersMap = new Map();

    // Ambil draft tersimpan terlebih dahulu
    const savedDrafts = await query(
      'SELECT question_id, selected_option_id FROM exam_attempt_answers WHERE attempt_id = $1',
      [attemptId]
    );
    savedDrafts.rows.forEach((row) => {
      studentAnswersMap.set(row.question_id, row.selected_option_id);
    });

    // Override dengan answers array dari body jika disediakan
    if (Array.isArray(answers)) {
      answers.forEach((ans) => {
        studentAnswersMap.set(ans.question_id, ans.selected_option_id);
      });
    }

    // 4. Evaluasi setiap soal dan simpan ke database
    for (const [qId, official] of questionMap.entries()) {
      const selectedOptionId = studentAnswersMap.get(qId) || null;
      const isCorrect = selectedOptionId === official.correct_option_id;

      if (isCorrect) correctCount++;

      // Simpan status koreksi jawaban ke database
      await query(
        `INSERT INTO exam_attempt_answers (attempt_id, question_id, selected_option_id, is_correct, answered_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (attempt_id, question_id) 
         DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id, 
                       is_correct = EXCLUDED.is_correct,
                       answered_at = NOW()`,
        [attemptId, qId, selectedOptionId, isCorrect]
      );

      // Detail evaluasi untuk ditampilkan ke mahasiswa
      evaluations.push({
        question_id: qId,
        question_text: official.question_text,
        selected_option_id: selectedOptionId,
        correct_option_id: official.correct_option_id,
        correct_key: official.correct_key,
        correct_text: official.correct_text,
        is_correct: isCorrect,
        explanation: official.explanation,
      });
    }

    // 5. Hitung skor akhir di server
    const score = totalQuestions > 0 ? parseFloat(((correctCount / totalQuestions) * 100).toFixed(2)) : 0;

    // 6. Update attempt status
    const updateResult = await query(
      `UPDATE exam_attempts
       SET status = 'completed',
           total_questions = $1,
           correct_answers = $2,
           score = $3,
           submitted_at = NOW()
       WHERE id = $4
       RETURNING id, user_id, exam_id, status, total_questions, correct_answers, score, started_at, submitted_at`,
      [totalQuestions, correctCount, score, attemptId]
    );

    const passingScore = parseFloat(currentAttempt.passing_score || 70);
    const passed = score >= passingScore;

    // Kirim notifikasi penyelesaian ujian ke Student & Mentor terhubung (anti duplikasi via event_key)
    const studentInfo = await query('SELECT name FROM users WHERE id = $1', [userId]);
    await notifyExamCompleted({
      studentId: userId,
      studentName: studentInfo.rows[0]?.name || 'Pelajar',
      attemptId,
      examTitle: currentAttempt.title,
      score,
      passed,
    });

    res.status(200).json({
      success: true,
      status: 'success',
      message: isTimeout
        ? 'Ujian diselesaikan otomatis karena batas waktu telah berakhir.'
        : 'Ujian berhasil diselesaikan.',
      data: {
        attempt: updateResult.rows[0],
        exam_title: currentAttempt.title,
        passed,
        passing_score: passingScore,
        score,
        total_questions: totalQuestions,
        correct_answers: correctCount,
        evaluations, // Hasil tinjauan jawaban sesuai HTA (Evaluasi Jawaban)
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil riwayat ujian yang telah diselesaikan mahasiswa saat ini
 * Endpoint: GET /api/exams/history/my & GET /api/results
 */
export async function getMyExamHistory(req, res, next) {
  try {
    const userId = req.user.id;

    const result = await query(
      `SELECT 
         a.id AS attempt_id,
         a.exam_id,
         e.title AS exam_title,
         e.type AS exam_type,
         e.passing_score,
         a.status,
         a.total_questions,
         a.correct_answers,
         a.score,
         (a.score >= e.passing_score) AS passed,
         a.started_at,
         a.submitted_at
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1
       ORDER BY a.started_at DESC`,
      [userId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      count: result.rowCount,
      data: result.rows,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil detail evaluasi hasil ujian masa lalu milik mahasiswa
 * Endpoint: GET /api/exams/attempts/:attemptId & GET /api/results/:resultId
 */
export async function getAttemptDetails(req, res, next) {
  try {
    const attemptId = parseInt(req.params.attemptId || req.params.resultId, 10);
    const userId = req.user.id;

    const attemptResult = await query(
      `SELECT 
         a.id, a.user_id, a.exam_id, a.status, a.total_questions, a.correct_answers, a.score, a.started_at, a.submitted_at,
         e.title AS exam_title, e.type AS exam_type, e.passing_score
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, userId]
    );

    if (attemptResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Hasil pengerjaan tidak ditemukan atau Anda tidak memiliki akses.',
      });
    }

    const attempt = attemptResult.rows[0];

    // KEAMANAN: Jangan pernah membocorkan kunci jawaban atau pembahasan saat ujian masih in_progress!
    if (attempt.status !== 'completed') {
      const draftAnswersRes = await query(
        `SELECT
           q.id AS question_id,
           q.question_order,
           aa.selected_option_id,
           sel.option_key AS selected_key,
           sel.option_text AS selected_text
         FROM exam_attempt_answers aa
         JOIN exam_questions q ON q.id = aa.question_id
         LEFT JOIN question_options sel ON sel.id = aa.selected_option_id
         WHERE aa.attempt_id = $1
         ORDER BY q.question_order ASC`,
        [attemptId]
      );

      return res.status(200).json({
        success: true,
        status: 'success',
        data: {
          attempt,
          saved_answers: draftAnswersRes.rows,
          evaluations: [],
        },
      });
    }

    // Ambil detail jawaban dan review (hanya setelah ujian completed)
    const answersResult = await query(
      `SELECT 
         q.id AS question_id,
         q.question_text,
         q.explanation,
         aa.selected_option_id,
         sel.option_key AS selected_key,
         sel.option_text AS selected_text,
         cor.id AS correct_option_id,
         cor.option_key AS correct_key,
         cor.option_text AS correct_text,
         aa.is_correct
       FROM exam_attempt_answers aa
       JOIN exam_questions q ON q.id = aa.question_id
       LEFT JOIN question_options sel ON sel.id = aa.selected_option_id
       LEFT JOIN question_options cor ON cor.question_id = q.id AND cor.is_correct = true
       WHERE aa.attempt_id = $1
       ORDER BY q.question_order ASC`,
      [attemptId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        attempt,
        evaluations: answersResult.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil seluruh rekap nilai untuk ekspor PDF / Unduh Transkrip Nilai RPLearn
 * Sesuai mockup layar 10: "Hasil Belajar & Sertifikasi / Unduh Transkrip Nilai (PDF)"
 * Endpoint: GET /api/results/export/pdf-data
 */
export async function getGradeReportPDFData(req, res, next) {
  try {
    const userId = req.user.id;

    // 1. Ambil data profil mahasiswa
    const userRes = await query(
      'SELECT id, name, email, avatar_url, study_start_date, study_end_date FROM users WHERE id = $1',
      [userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Data pengguna tidak ditemukan.',
      });
    }

    const user = userRes.rows[0];

    // 2. Ambil nilai terbaik untuk setiap modul pertemuan (1–12)
    const modulesRes = await query(
      `SELECT 
         m.id AS meeting_id,
         m.meeting_number,
         m.title AS module_title,
         e.id AS exam_id,
         e.title AS exam_title,
         e.passing_score,
         COALESCE(MAX(a.score), NULL) AS best_score,
         BOOL_OR(a.score >= e.passing_score) AS is_passed,
         MAX(a.submitted_at) AS last_completed_at
       FROM meetings m
       LEFT JOIN exams e ON e.meeting_id = m.id
       LEFT JOIN exam_attempts a ON a.exam_id = e.id AND a.user_id = $1 AND a.status = 'completed'
       GROUP BY m.id, m.meeting_number, m.title, e.id, e.title, e.passing_score
       ORDER BY m.meeting_number ASC`,
      [userId]
    );

    // 3. Ambil data Final Exam
    const finalExamRes = await query(
      `SELECT 
         e.id AS exam_id,
         e.title AS exam_title,
         e.passing_score,
         COALESCE(MAX(a.score), NULL) AS best_score,
         BOOL_OR(a.score >= e.passing_score) AS is_passed,
         MAX(a.submitted_at) AS last_completed_at
       FROM exams e
       LEFT JOIN exam_attempts a ON a.exam_id = e.id AND a.user_id = $1 AND a.status = 'completed'
       WHERE e.type = 'final_exam'
       GROUP BY e.id, e.title, e.passing_score`,
      [userId]
    );

    const finalExam = finalExamRes.rows[0] || null;

    // 4. Kalkulasi statistik
    let totalScore = 0;
    let countedExams = 0;
    let completedModulesCount = 0;

    const moduleItems = modulesRes.rows.map((row) => {
      const scoreNum = row.best_score !== null ? parseFloat(row.best_score) : null;
      if (scoreNum !== null) {
        totalScore += scoreNum;
        countedExams++;
      }
      if (row.is_passed) {
        completedModulesCount++;
      }

      return {
        meeting_number: row.meeting_number,
        title: row.module_title,
        exam_id: row.exam_id,
        score: scoreNum,
        passing_score: parseFloat(row.passing_score || 70),
        status: row.is_passed ? 'Lulus' : scoreNum !== null ? 'Perlu Remedial' : 'Belum Dikerjakan',
        completed_at: row.last_completed_at,
      };
    });

    const finalScore = finalExam && finalExam.best_score !== null ? parseFloat(finalExam.best_score) : null;
    if (finalScore !== null) {
      totalScore += finalScore;
      countedExams++;
    }

    const averageScore = countedExams > 0 ? parseFloat((totalScore / countedExams).toFixed(2)) : 0;

    // Tentukan predikat akademik
    let gpaPredicate = 'Belum Ada Predikat';
    if (averageScore >= 85) gpaPredicate = 'A (Sangat Memuaskan)';
    else if (averageScore >= 75) gpaPredicate = 'B (Memuaskan)';
    else if (averageScore >= 60) gpaPredicate = 'C (Cukup)';
    else if (averageScore > 0) gpaPredicate = 'D (Kurang)';

    const isCertified = completedModulesCount >= 10 && finalExam?.is_passed === true;

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Data rekap nilai dan transkrip berhasil dimuat.',
      data: {
        document_title: 'Transkrip Nilai Akademik RPLearn',
        generated_at: new Date().toISOString(),
        student: {
          id: user.id,
          name: user.name,
          email: user.email,
          student_code: `RPL-${String(user.id).padStart(4, '0')}`,
          avatar_url: user.avatar_url,
          study_start_date: user.study_start_date,
          study_end_date: user.study_end_date,
        },
        modules: moduleItems,
        final_exam: finalExam
          ? {
              exam_id: finalExam.exam_id,
              title: finalExam.exam_title,
              score: finalScore,
              passing_score: parseFloat(finalExam.passing_score || 75),
              status: finalExam.is_passed ? 'Lulus' : finalScore !== null ? 'Perlu Remedial' : 'Belum Dikerjakan',
              completed_at: finalExam.last_completed_at,
            }
          : null,
        statistics: {
          total_modules: modulesRes.rows.length,
          completed_modules: completedModulesCount,
          counted_exams: countedExams,
          average_score: averageScore,
          gpa_predicate: gpaPredicate,
          is_certified: isCertified,
          certificate_id: isCertified ? `CERT-RPL-${new Date().getFullYear()}-${String(user.id).padStart(4, '0')}` : null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}
