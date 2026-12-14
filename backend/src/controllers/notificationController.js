import { query } from '../config/db.js';

/**
 * Daftar notifikasi milik pengguna yang sedang login + jumlah belum dibaca
 * GET /api/notifications
 */
export async function getNotifications(req, res, next) {
  try {
    const userId = req.user.id;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);

    const listRes = await query(
      `SELECT id, type, title, message, is_read, read_at, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit]
    );

    const unreadRes = await query(
      'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = false',
      [userId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      unread_count: unreadRes.rows[0].count || 0,
      count: listRes.rowCount,
      data: listRes.rows,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Menandai satu notifikasi sebagai sudah dibaca (ownership-checked)
 * PATCH /api/notifications/:id/read
 */
export async function markNotificationRead(req, res, next) {
  try {
    const userId = req.user.id;
    const notifId = parseInt(req.params.id, 10);

    if (isNaN(notifId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID notifikasi tidak valid.',
      });
    }

    const result = await query(
      `UPDATE notifications
       SET is_read = true, read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND user_id = $2
       RETURNING id, type, title, message, is_read, read_at, created_at`,
      [notifId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Notifikasi tidak ditemukan atau bukan milik Anda.',
      });
    }

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Notifikasi ditandai sudah dibaca.',
      data: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Menandai seluruh notifikasi milik pengguna sebagai sudah dibaca
 * PATCH /api/notifications/read-all
 */
export async function markAllNotificationsRead(req, res, next) {
  try {
    const userId = req.user.id;

    const result = await query(
      `UPDATE notifications
       SET is_read = true, read_at = COALESCE(read_at, NOW())
       WHERE user_id = $1 AND is_read = false`,
      [userId]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Seluruh notifikasi telah ditandai sudah dibaca.',
      data: { updated_count: result.rowCount },
    });
  } catch (err) {
    next(err);
  }
}
