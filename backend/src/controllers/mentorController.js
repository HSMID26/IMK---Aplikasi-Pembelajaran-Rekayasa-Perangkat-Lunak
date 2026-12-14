import { query } from '../config/db.js';
import { createMentorInvitation } from '../services/invitationService.js';
import { notifyInvitationCreated } from '../services/notificationEventService.js';

/**
 * Dashboard Ringkasan Mentor (HANYA data Pelajar yang terhubung dengan Mentor ini)
 * GET /api/mentor/dashboard
 */
export async function getMentorDashboard(req, res, next) {
  try {
    const mentorId = req.user.id;

    const studentsRes = await query(
      `SELECT COUNT(*)::int AS total_students,
              COUNT(*) FILTER (WHERE u.account_status = 'active')::int AS active_students
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.mentor_id = $1`,
      [mentorId]
    );

    const invitationsRes = await query(
      `SELECT
         COUNT(*)::int AS total_invitations,
         COUNT(*) FILTER (WHERE status = 'pending' AND expires_at > NOW())::int AS active_invitations,
         COUNT(*) FILTER (WHERE status = 'used')::int AS used_invitations
       FROM mentor_invitations
       WHERE mentor_id = $1`,
      [mentorId]
    );

    const examStatsRes = await query(
      `SELECT COUNT(a.id)::int AS completed_exam_attempts,
              COALESCE(AVG(a.score), 0)::numeric(5,2) AS average_student_score
       FROM exam_attempts a
       JOIN student_profiles sp ON sp.user_id = a.user_id
       WHERE sp.mentor_id = $1 AND a.status = 'completed'`,
      [mentorId]
    );

    const recentActivitiesRes = await query(
      `SELECT u.id AS student_id, u.name AS student_name,
              e.title AS exam_title, a.score, a.submitted_at
       FROM exam_attempts a
       JOIN student_profiles sp ON sp.user_id = a.user_id
       JOIN users u ON u.id = sp.user_id
       JOIN exams e ON e.id = a.exam_id
       WHERE sp.mentor_id = $1 AND a.status = 'completed'
       ORDER BY a.submitted_at DESC
       LIMIT 5`,
      [mentorId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        students_summary: studentsRes.rows[0],
        invitations_summary: invitationsRes.rows[0],
        exam_summary: {
          completed_exam_attempts: examStatsRes.rows[0].completed_exam_attempts,
          average_student_score: parseFloat(examStatsRes.rows[0].average_student_score || 0),
        },
        recent_activities: recentActivitiesRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Profil akun Mentor sendiri
 * GET /api/mentor/profile
 */
export async function getMentorProfile(req, res, next) {
  try {
    const mentorId = req.user.id;
    const result = await query(
      `SELECT u.id, u.name AS full_name, u.name, u.email, u.phone, u.role, u.avatar_url,
              u.account_status, u.email_verified_at, u.phone_verified_at, u.created_at,
              mp.mentor_type, mp.education_level, mp.school_name, mp.nuptk,
              mp.university_name, mp.study_program, mp.lecturer_identity_type,
              mp.lecturer_identity_number, mp.nip, mp.approval_status, mp.approved_at
       FROM users u
       JOIN mentor_profiles mp ON mp.user_id = u.id
       WHERE u.id = $1`,
      [mentorId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Profil Mentor tidak ditemukan.',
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
 * Pembaruan profil akun Mentor sendiri (tidak boleh mengubah role atau approval_status)
 * PUT /api/mentor/profile
 */
export async function updateMentorProfile(req, res, next) {
  try {
    const mentorId = req.user.id;
    const fullName = (req.body.full_name || req.body.name || '').trim();
    const avatarUrl = req.body.avatar_url || null;

    if (fullName.length < 2) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nama lengkap wajib diisi (minimal 2 karakter).',
      });
    }

    const updated = await query(
      `UPDATE users
       SET name = $1, avatar_url = COALESCE($2, avatar_url), updated_at = NOW()
       WHERE id = $3
       RETURNING id, name AS full_name, name, email, phone, role, avatar_url, updated_at`,
      [fullName, avatarUrl, mentorId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Profil Mentor berhasil diperbarui.',
      data: updated.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Daftar Pelajar yang terhubung dengan Mentor ini
 * GET /api/mentor/students
 */
export async function listAssignedStudents(req, res, next) {
  try {
    const mentorId = req.user.id;

    const totalSubsRes = await query('SELECT COUNT(*)::int AS count FROM submaterials');
    const totalSubs = totalSubsRes.rows[0].count || 1;

    const result = await query(
      `SELECT u.id, u.name AS full_name, u.email, u.phone, u.account_status, u.created_at,
              sp.student_type, sp.education_level, sp.school_name, sp.nis, sp.nisn,
              sp.university_name, sp.study_program, sp.student_identity_number,
              COUNT(DISTINCT p.submaterial_id)::int AS completed_submaterials,
              ROUND((COUNT(DISTINCT p.submaterial_id)::numeric / $2) * 100, 1) AS progress_percentage,
              COUNT(DISTINCT a.id) FILTER (WHERE a.status = 'completed')::int AS completed_exams,
              COALESCE(AVG(a.score) FILTER (WHERE a.status = 'completed'), 0)::numeric(5,2) AS average_score
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       LEFT JOIN user_learning_progress p ON p.user_id = u.id
       LEFT JOIN exam_attempts a ON a.user_id = u.id
       WHERE sp.mentor_id = $1
       GROUP BY u.id, sp.id
       ORDER BY u.created_at DESC`,
      [mentorId, totalSubs]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      count: result.rowCount,
      data: result.rows.map((r) => ({
        ...r,
        progress_percentage: parseFloat(r.progress_percentage || 0),
        average_score: parseFloat(r.average_score || 0),
      })),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Detail profil satu Pelajar bimbingan (dilindungi requireMentorOwnership)
 * GET /api/mentor/students/:studentId
 */
export async function getAssignedStudentDetail(req, res, next) {
  try {
    const studentId = req.targetStudentId;

    const result = await query(
      `SELECT u.id, u.name AS full_name, u.email, u.phone, u.avatar_url,
              u.account_status, u.study_start_date, u.study_end_date, u.created_at,
              sp.student_type, sp.education_level, sp.school_name, sp.nis, sp.nisn,
              sp.university_name, sp.study_program, sp.student_identity_number
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [studentId]
    );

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
 * Perkembangan belajar Pelajar bimbingan (dilindungi requireMentorOwnership)
 * GET /api/mentor/students/:studentId/progress
 */
export async function getAssignedStudentProgress(req, res, next) {
  try {
    const studentId = req.targetStudentId;

    const meetingsRes = await query(
      `SELECT m.id, m.meeting_number, m.title,
              COUNT(s.id)::int AS total_submaterials,
              COUNT(p.id)::int AS completed_submaterials
       FROM meetings m
       LEFT JOIN submaterials s ON s.meeting_id = m.id
       LEFT JOIN user_learning_progress p ON p.submaterial_id = s.id AND p.user_id = $1
       GROUP BY m.id, m.meeting_number, m.title
       ORDER BY m.meeting_number ASC`,
      [studentId]
    );

    const totalSubs = meetingsRes.rows.reduce((acc, m) => acc + m.total_submaterials, 0);
    const completedSubs = meetingsRes.rows.reduce((acc, m) => acc + m.completed_submaterials, 0);

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        student_id: studentId,
        total_submaterials: totalSubs,
        completed_submaterials: completedSubs,
        progress_percentage: totalSubs > 0 ? Math.round((completedSubs / totalSubs) * 100) : 0,
        meetings: meetingsRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Hasil Exam Check & Final Exam Pelajar bimbingan (read-only, dilindungi requireMentorOwnership)
 * GET /api/mentor/students/:studentId/exam-results
 */
export async function getAssignedStudentExamResults(req, res, next) {
  try {
    const studentId = req.targetStudentId;

    const results = await query(
      `SELECT a.id AS attempt_id, a.exam_id, e.title AS exam_title, e.type AS exam_type,
              e.passing_score, a.status, a.total_questions, a.correct_answers,
              a.score, (a.score >= e.passing_score) AS passed, a.started_at, a.submitted_at
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1
       ORDER BY a.started_at DESC`,
      [studentId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      count: results.rowCount,
      data: results.rows,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Daftar undangan milik Mentor
 * GET /api/mentor/invitations
 */
export async function listMentorInvitations(req, res, next) {
  try {
    const mentorId = req.user.id;

    // Sinkronkan status expired secara otomatis
    await query(
      `UPDATE mentor_invitations
       SET status = 'expired'
       WHERE mentor_id = $1 AND status = 'pending' AND expires_at < NOW()`,
      [mentorId]
    );

    const result = await query(
      `SELECT inv.id, inv.code, inv.student_email, inv.status, inv.expires_at,
              inv.used_by_user_id, u.name AS used_by_name, u.email AS used_by_email,
              inv.used_at, inv.revoked_at, inv.created_at
       FROM mentor_invitations inv
       LEFT JOIN users u ON u.id = inv.used_by_user_id
       WHERE inv.mentor_id = $1
       ORDER BY inv.created_at DESC`,
      [mentorId]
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
 * Buat undangan baru oleh Mentor aktif
 * POST /api/mentor/invitations
 */
export async function createInvitationHandler(req, res, next) {
  try {
    const mentorId = req.user.id;
    const { student_email, expires_in_days } = req.body || {};

    if (student_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(student_email).trim())) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Format email tujuan undangan tidak valid.',
      });
    }

    const invitation = await createMentorInvitation({
      mentorId,
      studentEmail: student_email || null,
      expiresInDays: expires_in_days || null,
    });

    await notifyInvitationCreated({
      mentorId,
      invitationId: invitation.id,
      code: invitation.code,
      studentEmail: invitation.student_email,
    });

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Undangan Pelajar berhasil dibuat.',
      data: invitation,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Detail satu undangan milik Mentor
 * GET /api/mentor/invitations/:id
 */
export async function getMentorInvitationById(req, res, next) {
  try {
    const mentorId = req.user.id;
    const invId = parseInt(req.params.id, 10);

    if (isNaN(invId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID undangan tidak valid.',
      });
    }

    const result = await query(
      `SELECT id, code, student_email, status, expires_at, used_by_user_id, used_at, revoked_at, created_at
       FROM mentor_invitations
       WHERE id = $1 AND mentor_id = $2`,
      [invId, mentorId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Undangan tidak ditemukan atau bukan milik Anda.',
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
 * Mencabut (revoke) undangan yang masih pending milik Mentor
 * DELETE /api/mentor/invitations/:id
 */
export async function revokeMentorInvitation(req, res, next) {
  try {
    const mentorId = req.user.id;
    const invId = parseInt(req.params.id, 10);

    if (isNaN(invId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID undangan tidak valid.',
      });
    }

    const existing = await query(
      'SELECT id, status FROM mentor_invitations WHERE id = $1 AND mentor_id = $2',
      [invId, mentorId]
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Undangan tidak ditemukan atau bukan milik Anda.',
      });
    }

    if (existing.rows[0].status !== 'pending') {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: `Undangan dengan status '${existing.rows[0].status}' tidak dapat dicabut.`,
      });
    }

    await query(
      "UPDATE mentor_invitations SET status = 'revoked', revoked_at = NOW() WHERE id = $1",
      [invId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Undangan berhasil dicabut.',
    });
  } catch (err) {
    next(err);
  }
}
