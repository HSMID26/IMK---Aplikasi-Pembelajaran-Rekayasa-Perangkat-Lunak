import { pool, query } from '../config/db.js';
import { env } from '../config/env.js';

const MAX_SESSION_SECONDS = env.LEARNING_SESSION_MAX_SECONDS; // Default 7200 detik (2 jam)

/**
 * Memulai sesi belajar aktual pada satu submateri.
 * - Menggunakan server timestamp (NOW()), mengabaikan timestamp/durasi client.
 * - Mencegah sesi aktif ganda/overlapping secara atomik dalam transaksi DB.
 * - Menangani sesi terbengkalai (abandoned) tanpa logout dengan status 'expired'.
 * POST /api/learning-sessions/start
 */
export async function startLearningSession(req, res, next) {
  const userId = req.user.id;
  const submaterialId = parseInt(req.body?.submaterial_id, 10);

  if (isNaN(submaterialId) || submaterialId < 1) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'submaterial_id wajib berupa angka yang valid.',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Pastikan submateri ada
    const subRes = await client.query('SELECT id, title FROM submaterials WHERE id = $1', [submaterialId]);
    if (subRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Submateri tidak ditemukan.',
      });
    }

    // Periksa sesi aktif milik user saat ini (FOR UPDATE untuk mencegah race condition overlap)
    const activeRes = await client.query(
      `SELECT id, submaterial_id, started_at,
              FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)))::int AS elapsed_seconds
       FROM learning_sessions
       WHERE user_id = $1 AND status = 'active'
       FOR UPDATE`,
      [userId]
    );

    if (activeRes.rows.length > 0) {
      const existing = activeRes.rows[0];
      const elapsed = Math.max(0, existing.elapsed_seconds || 0);

      // Jika sesi masih aktif untuk submateri yang sama dan belum melewati batas maksimal -> kembalikan idempoten
      if (existing.submaterial_id === submaterialId && elapsed < MAX_SESSION_SECONDS) {
        await client.query('COMMIT');
        return res.status(200).json({
          success: true,
          status: 'success',
          message: 'Sesi belajar aktif untuk submateri ini masih berlangsung.',
          data: {
            session: {
              id: existing.id,
              user_id: userId,
              submaterial_id: existing.submaterial_id,
              started_at: existing.started_at,
              status: 'active',
            },
            reused: true,
          },
        });
      }

      // Tutup sesi lama (expired jika abandoned >= MAX_SESSION_SECONDS, atau completed jika pindah submateri)
      const boundedSeconds = Math.min(MAX_SESSION_SECONDS, elapsed);
      const closeStatus = elapsed >= MAX_SESSION_SECONDS ? 'expired' : 'completed';

      await client.query(
        `UPDATE learning_sessions
         SET status = $1, ended_at = NOW(), duration_seconds = $2
         WHERE id = $3`,
        [closeStatus, boundedSeconds, existing.id]
      );
    }

    const insertRes = await client.query(
      `INSERT INTO learning_sessions (user_id, submaterial_id, started_at, status, duration_seconds)
       VALUES ($1, $2, NOW(), 'active', 0)
       RETURNING id, user_id, submaterial_id, started_at, ended_at, duration_seconds, status`,
      [userId, submaterialId]
    );

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Sesi belajar dimulai.',
      data: {
        session: insertRes.rows[0],
        reused: false,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Mengakhiri sesi belajar dan menghitung durasi aktual strictly di sisi server.
 * Segala parameter durasi dari client diabaikan sepenuhnya (anti manipulasi).
 * POST /api/learning-sessions/:sessionId/end
 */
export async function endLearningSession(req, res, next) {
  const userId = req.user.id;
  const sessionId = parseInt(req.params.sessionId, 10);

  if (isNaN(sessionId) || sessionId < 1) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'ID sesi belajar tidak valid.',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Validasi kepemilikan sesi (IDOR protection)
    const sessionRes = await client.query(
      `SELECT id, user_id, submaterial_id, started_at, status,
              FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)))::int AS elapsed_seconds
       FROM learning_sessions
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [sessionId, userId]
    );

    if (sessionRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Sesi belajar tidak ditemukan atau bukan milik Anda.',
      });
    }

    const session = sessionRes.rows[0];
    if (session.status !== 'active') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        status: 'error',
        message: `Sesi belajar ini sudah berakhir dengan status '${session.status}'.`,
      });
    }

    const elapsed = Math.max(0, session.elapsed_seconds || 0);
    const boundedSeconds = Math.min(MAX_SESSION_SECONDS, elapsed);
    const finalStatus = elapsed >= MAX_SESSION_SECONDS ? 'expired' : 'completed';

    const updatedRes = await client.query(
      `UPDATE learning_sessions
       SET status = $1, ended_at = NOW(), duration_seconds = $2
       WHERE id = $3
       RETURNING id, user_id, submaterial_id, started_at, ended_at, duration_seconds, status`,
      [finalStatus, boundedSeconds, sessionId]
    );

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Sesi belajar berhasil diakhiri.',
      data: {
        session: updatedRes.rows[0],
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Ringkasan waktu belajar aktual Pelajar (memisahkan durasi baca materi dan durasi ujian)
 * GET /api/learning-sessions/summary
 */
export async function getLearningTimeSummary(req, res, next) {
  try {
    const userId = req.user.id;

    // Tutup otomatis sesi aktif yang terbengkalai melewati MAX_SESSION_SECONDS
    await query(
      `UPDATE learning_sessions
       SET status = 'expired',
           ended_at = started_at + ($2 || ' seconds')::interval,
           duration_seconds = $2
       WHERE user_id = $1
         AND status = 'active'
         AND EXTRACT(EPOCH FROM (NOW() - started_at)) >= $2`,
      [userId, MAX_SESSION_SECONDS]
    );

    const materialRes = await query(
      `SELECT COUNT(*)::int AS completed_sessions,
              COALESCE(SUM(duration_seconds), 0)::int AS material_study_seconds
       FROM learning_sessions
       WHERE user_id = $1 AND status IN ('completed', 'expired')`,
      [userId]
    );

    const examRes = await query(
      `SELECT COALESCE(SUM(
                CASE
                  WHEN a.submitted_at IS NOT NULL AND a.started_at IS NOT NULL AND a.submitted_at >= a.started_at
                  THEN LEAST(COALESCE(e.duration_minutes, 90) * 60, EXTRACT(EPOCH FROM (a.submitted_at - a.started_at)))
                  ELSE 0
                END
              ), 0)::int AS exam_study_seconds
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1 AND a.status = 'completed'`,
      [userId]
    );

    const activeRes = await query(
      `SELECT id, submaterial_id, started_at, status
       FROM learning_sessions
       WHERE user_id = $1 AND status = 'active'
       LIMIT 1`,
      [userId]
    );

    const materialSeconds = materialRes.rows[0].material_study_seconds || 0;
    const examSeconds = examRes.rows[0].exam_study_seconds || 0;
    const materialMinutes = Math.round(materialSeconds / 60);
    const examMinutes = Math.round(examSeconds / 60);

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        completed_material_sessions: materialRes.rows[0].completed_sessions || 0,
        material_study_seconds: materialSeconds,
        material_study_minutes: materialMinutes,
        exam_study_seconds: examSeconds,
        exam_study_minutes: examMinutes,
        total_study_minutes: materialMinutes + examMinutes,
        active_session: activeRes.rows[0] || null,
      },
    });
  } catch (err) {
    next(err);
  }
}
