import { query } from '../config/db.js';
import { notifyModuleCompleted } from '../services/notificationEventService.js';

/**
 * Mengambil daftar 12 pertemuan materi RPL
 * Jika pengguna terautentikasi, sertakan progres penyelesaian per modul
 */
export async function getMeetings(req, res, next) {
  try {
    const userId = req.user?.id || null;

    let sql = `
      SELECT 
         m.id, 
         m.meeting_number, 
         m.title, 
         m.description,
         COUNT(DISTINCT s.id)::int AS submaterials_count,
         e.id AS exam_check_id
       FROM meetings m
       LEFT JOIN submaterials s ON s.meeting_id = m.id
       LEFT JOIN exams e ON e.meeting_id = m.id AND e.type = 'exam_check'
       GROUP BY m.id, m.meeting_number, m.title, m.description, e.id
       ORDER BY m.meeting_number ASC;
    `;

    if (userId) {
      sql = `
        SELECT 
           m.id, 
           m.meeting_number, 
           m.title, 
           m.description,
           COUNT(DISTINCT s.id)::int AS submaterials_count,
           COUNT(DISTINCT p.submaterial_id)::int AS completed_submaterials_count,
           CASE 
             WHEN COUNT(DISTINCT s.id) > 0 AND COUNT(DISTINCT s.id) = COUNT(DISTINCT p.submaterial_id) THEN true 
             ELSE false 
           END AS is_completed,
           e.id AS exam_check_id
         FROM meetings m
         LEFT JOIN submaterials s ON s.meeting_id = m.id
         LEFT JOIN user_learning_progress p ON p.submaterial_id = s.id AND p.user_id = $1
         LEFT JOIN exams e ON e.meeting_id = m.id AND e.type = 'exam_check'
         GROUP BY m.id, m.meeting_number, m.title, m.description, e.id
         ORDER BY m.meeting_number ASC;
      `;
    }

    const result = userId ? await query(sql, [userId]) : await query(sql);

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
 * Mengambil detail satu pertemuan beserta seluruh submateri & exam check terkait
 */
export async function getMeetingByNumber(req, res, next) {
  try {
    const meetingNumber = parseInt(req.params.meetingNumber, 10);
    const userId = req.user?.id || null;

    if (isNaN(meetingNumber) || meetingNumber < 1 || meetingNumber > 12) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nomor pertemuan harus berupa angka antara 1 dan 12.',
      });
    }

    // 1. Ambil info pertemuan
    const meetingResult = await query(
      'SELECT id, meeting_number, title, description, created_at FROM meetings WHERE meeting_number = $1',
      [meetingNumber]
    );

    if (meetingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: `Pertemuan ${meetingNumber} tidak ditemukan.`,
      });
    }

    const meeting = meetingResult.rows[0];

    // 2. Ambil daftar submateri pada pertemuan tersebut beserta status penyelesaian user
    let submaterialsSql = `
      SELECT id, order_index, title, content 
      FROM submaterials 
      WHERE meeting_id = $1 
      ORDER BY order_index ASC
    `;

    if (userId) {
      submaterialsSql = `
        SELECT s.id, s.order_index, s.title, s.content,
               (p.id IS NOT NULL) AS is_completed
        FROM submaterials s
        LEFT JOIN user_learning_progress p ON p.submaterial_id = s.id AND p.user_id = $2
        WHERE s.meeting_id = $1
        ORDER BY s.order_index ASC
      `;
    }

    const submaterialsResult = userId
      ? await query(submaterialsSql, [meeting.id, userId])
      : await query(submaterialsSql, [meeting.id]);

    // 3. Ambil exam check terkait
    const examResult = await query(
      'SELECT id, title, duration_minutes, passing_score FROM exams WHERE meeting_id = $1 AND type = $2',
      [meeting.id, 'exam_check']
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...meeting,
        meeting,
        submaterials: submaterialsResult.rows,
        exam_check: examResult.rows[0] || null,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil satu submateri spesifik dengan info navigasi Next & Previous
 */
export async function getSubmaterialById(req, res, next) {
  try {
    const submaterialId = parseInt(req.params.id, 10);
    const userId = req.user?.id || null;

    if (isNaN(submaterialId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID submateri tidak valid.',
      });
    }

    const result = await query(
      `SELECT 
         s.id, 
         s.meeting_id, 
         s.order_index, 
         s.title, 
         s.content,
         m.meeting_number,
         m.title AS meeting_title
       FROM submaterials s
       JOIN meetings m ON m.id = s.meeting_id
       WHERE s.id = $1`,
      [submaterialId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Submateri tidak ditemukan.',
      });
    }

    const currentSubmaterial = result.rows[0];

    // Cek apakah user telah menyelesaikan submateri ini
    let isCompleted = false;
    if (userId) {
      const progCheck = await query(
        'SELECT id FROM user_learning_progress WHERE user_id = $1 AND submaterial_id = $2',
        [userId, submaterialId]
      );
      isCompleted = progCheck.rows.length > 0;
    }

    // Cari navigasi sebelumnya (previous) dan selanjutnya (next)
    const prevResult = await query(
      `SELECT id, title, order_index FROM submaterials 
       WHERE meeting_id = $1 AND order_index < $2 
       ORDER BY order_index DESC LIMIT 1`,
      [currentSubmaterial.meeting_id, currentSubmaterial.order_index]
    );

    const nextResult = await query(
      `SELECT id, title, order_index FROM submaterials 
       WHERE meeting_id = $1 AND order_index > $2 
       ORDER BY order_index ASC LIMIT 1`,
      [currentSubmaterial.meeting_id, currentSubmaterial.order_index]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...currentSubmaterial,
        is_completed: isCompleted,
        navigation: {
          previous: prevResult.rows[0] || null,
          next: nextResult.rows[0] || null,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Menandai submateri selesai dipelajari (POST /api/progress)
 */
export async function markProgress(req, res, next) {
  try {
    const userId = req.user.id;
    const { submaterial_id } = req.body;

    if (!submaterial_id) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Parameter submaterial_id wajib disertakan.',
      });
    }

    // Pastikan submateri ada
    const subCheck = await query('SELECT id, meeting_id, title FROM submaterials WHERE id = $1', [submaterial_id]);
    if (subCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Submateri tidak ditemukan.',
      });
    }

    // Simpan progres ke database (Idempotent: ON CONFLICT DO NOTHING)
    const insertResult = await query(
      `INSERT INTO user_learning_progress (user_id, submaterial_id, completed_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id, submaterial_id) 
       DO UPDATE SET completed_at = NOW()
       RETURNING id, user_id, submaterial_id, completed_at`,
      [userId, submaterial_id]
    );

    // Cek apakah seluruh submateri pada modul ini tuntas -> kirim notifikasi (anti duplikasi via event_key)
    const meetingId = subCheck.rows[0].meeting_id;
    const modCheck = await query(
      `SELECT m.meeting_number, m.title,
              COUNT(s.id)::int AS total_subs,
              COUNT(p.id)::int AS completed_subs
       FROM meetings m
       JOIN submaterials s ON s.meeting_id = m.id
       LEFT JOIN user_learning_progress p ON p.submaterial_id = s.id AND p.user_id = $1
       WHERE m.id = $2
       GROUP BY m.id, m.meeting_number, m.title`,
      [userId, meetingId]
    );

    if (
      modCheck.rows.length > 0 &&
      modCheck.rows[0].total_subs > 0 &&
      modCheck.rows[0].total_subs === modCheck.rows[0].completed_subs
    ) {
      await notifyModuleCompleted({
        studentId: userId,
        meetingNumber: modCheck.rows[0].meeting_number,
        meetingTitle: modCheck.rows[0].title,
      });
    }

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Progres materi berhasil disimpan.',
      data: insertResult.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengambil daftar ID submateri yang telah diselesaikan mahasiswa (GET /api/progress)
 */
export async function getUserProgress(req, res, next) {
  try {
    const userId = req.user.id;

    const result = await query(
      `SELECT p.id, p.submaterial_id, p.completed_at, s.title, s.meeting_id, m.meeting_number
       FROM user_learning_progress p
       JOIN submaterials s ON s.id = p.submaterial_id
       JOIN meetings m ON m.id = s.meeting_id
       WHERE p.user_id = $1
       ORDER BY p.completed_at DESC`,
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
 * Mengambil ringkasan persentase progres belajar mahasiswa (GET /api/progress/summary)
 */
export async function getProgressSummary(req, res, next) {
  try {
    const userId = req.user.id;

    const totalSubmaterialsRes = await query('SELECT COUNT(*)::int AS count FROM submaterials');
    const totalCount = totalSubmaterialsRes.rows[0].count || 0;

    const completedRes = await query(
      'SELECT COUNT(*)::int AS count FROM user_learning_progress WHERE user_id = $1',
      [userId]
    );
    const completedCount = completedRes.rows[0].count || 0;

    const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        total_submaterials: totalCount,
        completed_submaterials: completedCount,
        progress_percentage: percentage,
      },
    });
  } catch (err) {
    next(err);
  }
}
