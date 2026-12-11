import { query } from '../config/db.js';
import { getDashboardSummary } from './dashboardController.js';
import { getUserProgress } from './materialController.js';
import { getMyExamHistory, getAttemptDetails } from './examController.js';

/**
 * Dashboard khusus Pelajar (menggunakan ulang getDashboardSummary existing)
 * GET /api/student/dashboard
 */
export async function getStudentDashboard(req, res, next) {
  return getDashboardSummary(req, res, next);
}

/**
 * Profil akun Pelajar sendiri
 * GET /api/student/profile
 */
export async function getStudentProfile(req, res, next) {
  try {
    const studentId = req.user.id;
    const result = await query(
      `SELECT u.id, u.name AS full_name, u.name, u.email, u.phone, u.role, u.avatar_url,
              u.account_status, u.email_verified_at, u.study_start_date, u.study_end_date, u.created_at,
              sp.student_type, sp.mentor_id, sp.education_level, sp.school_name, sp.nis, sp.nisn,
              sp.university_name, sp.study_program, sp.student_identity_number
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [studentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Profil Pelajar tidak ditemukan.',
      });
    }

    res.status(200).json({
      success: true,
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Pembaruan profil Pelajar sendiri (tidak boleh mengubah mentor_id atau role)
 * PUT /api/student/profile
 */
export async function updateStudentProfile(req, res, next) {
  try {
    if (req.body.mentor_id !== undefined || req.body.role !== undefined || req.body.user_id !== undefined) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Anda tidak diperbolehkan mengubah mentor_id, role, atau user_id.',
      });
    }

    const studentId = req.user.id;
    const fullName = (req.body.full_name || req.body.name || '').trim();
    const { avatar_url, study_start_date, study_end_date } = req.body;

    if (fullName.length < 2) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nama lengkap wajib diisi (minimal 2 karakter).',
      });
    }

    const updated = await query(
      `UPDATE users
       SET name = $1,
           avatar_url = COALESCE($2, avatar_url),
           study_start_date = COALESCE($3, study_start_date),
           study_end_date = COALESCE($4, study_end_date),
           updated_at = NOW()
       WHERE id = $5
       RETURNING id, name AS full_name, name, email, phone, role, avatar_url, study_start_date, study_end_date, updated_at`,
      [fullName, avatar_url || null, study_start_date || null, study_end_date || null, studentId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Profil Pelajar berhasil diperbarui.',
      data: updated.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Informasi Mentor yang terhubung dengan Pelajar (hanya info publik/akademik aman, TANPA dokumen identitas)
 * GET /api/student/mentor
 */
export async function getConnectedMentor(req, res, next) {
  try {
    const studentId = req.user.id;

    const result = await query(
      `SELECT m.id, m.name AS full_name, m.email, m.avatar_url,
              mp.mentor_type, mp.education_level, mp.school_name,
              mp.university_name, mp.study_program
       FROM student_profiles sp
       JOIN users m ON m.id = sp.mentor_id
       LEFT JOIN mentor_profiles mp ON mp.user_id = m.id
       WHERE sp.user_id = $1`,
      [studentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Belum ada Mentor yang terhubung dengan akun Anda.',
      });
    }

    res.status(200).json({
      success: true,
      status: 'success',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Progres belajar Pelajar sendiri
 * GET /api/student/learning-progress
 */
export async function getStudentLearningProgress(req, res, next) {
  return getUserProgress(req, res, next);
}

/**
 * Daftar hasil ujian Pelajar sendiri
 * GET /api/student/exam-results
 */
export async function getStudentExamResults(req, res, next) {
  return getMyExamHistory(req, res, next);
}

/**
 * Detail satu hasil ujian Pelajar sendiri (strictly scoped to req.user.id)
 * GET /api/student/exam-results/:id
 */
export async function getStudentExamResultById(req, res, next) {
  req.params.attemptId = req.params.id;
  return getAttemptDetails(req, res, next);
}

/**
 * Payload PDF hasil ujian tertentu milik Pelajar sendiri
 * GET /api/student/exam-results/:id/pdf
 */
export async function getStudentExamResultPdf(req, res, next) {
  try {
    const attemptId = parseInt(req.params.id, 10);
    const studentId = req.user.id;

    if (isNaN(attemptId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID hasil ujian tidak valid.',
      });
    }

    const attemptRes = await query(
      `SELECT a.id AS attempt_id, a.status, a.total_questions, a.correct_answers,
              a.score, a.started_at, a.submitted_at,
              e.title AS exam_title, e.type AS exam_type, e.passing_score,
              u.name AS student_name, u.email AS student_email
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       JOIN users u ON u.id = a.user_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, studentId]
    );

    if (attemptRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Hasil ujian tidak ditemukan atau Anda tidak memiliki akses.',
      });
    }

    const row = attemptRes.rows[0];
    const score = parseFloat(row.score || 0);
    const passingScore = parseFloat(row.passing_score || 70);

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        document_title: `Laporan Hasil Ujian - ${row.exam_title}`,
        generated_at: new Date().toISOString(),
        student: {
          name: row.student_name,
          email: row.student_email,
        },
        exam: {
          attempt_id: row.attempt_id,
          title: row.exam_title,
          type: row.exam_type,
          total_questions: row.total_questions,
          correct_answers: row.correct_answers,
          score,
          passing_score: passingScore,
          passed: score >= passingScore,
          started_at: row.started_at,
          submitted_at: row.submitted_at,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Kalender belajar Pelajar sendiri (rentang studi + tanggal aktivitas materi & ujian)
 * GET /api/student/calendar
 */
export async function getStudentCalendar(req, res, next) {
  try {
    const studentId = req.user.id;

    const userRes = await query(
      'SELECT study_start_date, study_end_date FROM users WHERE id = $1',
      [studentId]
    );

    const materialEvents = await query(
      `SELECT p.completed_at AS date, 'material_completed' AS type,
              s.title AS title, m.meeting_number
       FROM user_learning_progress p
       JOIN submaterials s ON s.id = p.submaterial_id
       JOIN meetings m ON m.id = s.meeting_id
       WHERE p.user_id = $1
       ORDER BY p.completed_at DESC`,
      [studentId]
    );

    const examEvents = await query(
      `SELECT COALESCE(a.submitted_at, a.started_at) AS date,
              'exam_attempt' AS type, e.title AS title, a.score, a.status
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1
       ORDER BY COALESCE(a.submitted_at, a.started_at) DESC`,
      [studentId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        study_period: userRes.rows[0] || { study_start_date: null, study_end_date: null },
        events: [...materialEvents.rows, ...examEvents.rows],
      },
    });
  } catch (err) {
    next(err);
  }
}
