import fs from 'fs';
import { pool, query } from '../config/db.js';
import { getPrivateDocumentFullPath } from '../middleware/upload.js';
import { syncUserAccountStatus } from '../services/verificationService.js';
import { notifyMentorApprovalDecision } from '../services/notificationEventService.js';

/**
 * Daftar pendaftaran Mentor untuk pengelola RPLearn (Admin)
 * GET /api/admin/mentor-applications?status=pending|approved|rejected
 */
export async function listMentorApplications(req, res, next) {
  try {
    const statusFilter = req.query.status ? String(req.query.status).trim().toLowerCase() : null;
    const validStatuses = ['pending', 'approved', 'rejected'];

    let sql = `
      SELECT u.id AS user_id, u.name AS full_name, u.email, u.phone, u.account_status,
             u.email_verified_at, u.phone_verified_at, u.created_at,
             mp.id AS application_id, mp.mentor_type, mp.education_level, mp.school_name,
             mp.nuptk, mp.university_name, mp.study_program, mp.lecturer_identity_type,
             mp.lecturer_identity_number, mp.nip, mp.approval_status,
             mp.approved_at, mp.approved_by, mp.rejection_reason
      FROM mentor_profiles mp
      JOIN users u ON u.id = mp.user_id
    `;
    const params = [];

    if (statusFilter && validStatuses.includes(statusFilter)) {
      sql += ' WHERE mp.approval_status = $1';
      params.push(statusFilter);
    }

    sql += ' ORDER BY mp.created_at DESC';

    const result = await query(sql, params);

    res.status(200).json({
      success: true,
      status: 'success',
      count: result.rowCount,
      data: result.rows.map((row) => ({
        ...row,
        email_verified: Boolean(row.email_verified_at),
        phone_verified: Boolean(row.phone_verified_at),
      })),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Detail satu pendaftaran Mentor beserta riwayat keputusan audit
 * GET /api/admin/mentor-applications/:id (id = user_id atau application_id)
 */
export async function getMentorApplicationDetail(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID pendaftaran Mentor tidak valid.',
      });
    }

    const result = await query(
      `SELECT u.id AS user_id, u.name AS full_name, u.email, u.phone, u.account_status,
              u.email_verified_at, u.phone_verified_at, u.created_at,
              mp.id AS application_id, mp.mentor_type, mp.education_level, mp.school_name,
              mp.nuptk, mp.university_name, mp.study_program, mp.lecturer_identity_type,
              mp.lecturer_identity_number, mp.nip, mp.identity_document_mime,
              mp.identity_document_size, mp.approval_status, mp.approved_at,
              mp.approved_by, mp.rejection_reason
       FROM mentor_profiles mp
       JOIN users u ON u.id = mp.user_id
       WHERE mp.user_id = $1 OR mp.id = $1
       LIMIT 1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Data pendaftaran Mentor tidak ditemukan.',
      });
    }

    const app = result.rows[0];

    const logsRes = await query(
      `SELECT l.id, l.decision, l.reason, l.created_at, reviewer.name AS reviewer_name
       FROM mentor_approval_logs l
       LEFT JOIN users reviewer ON reviewer.id = l.reviewer_user_id
       WHERE l.mentor_user_id = $1
       ORDER BY l.created_at DESC`,
      [app.user_id]
    );

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...app,
        email_verified: Boolean(app.email_verified_at),
        phone_verified: Boolean(app.phone_verified_at),
        has_identity_document: true,
        approval_logs: logsRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Mengakses dokumen identitas privat Mentor (HANYA pengelola berwenang)
 * GET /api/admin/mentor-applications/:id/document
 */
export async function getMentorIdentityDocument(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID pendaftaran Mentor tidak valid.',
      });
    }

    const result = await query(
      `SELECT mp.identity_document_path, mp.identity_document_mime
       FROM mentor_profiles mp
       WHERE mp.user_id = $1 OR mp.id = $1
       LIMIT 1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Dokumen identitas tidak ditemukan.',
      });
    }

    const { identity_document_path, identity_document_mime } = result.rows[0];
    const fullPath = getPrivateDocumentFullPath(identity_document_path);

    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'File dokumen identitas tidak tersedia di penyimpanan privat.',
      });
    }

    res.setHeader('Content-Type', identity_document_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    next(err);
  }
}

/**
 * Menyetujui pendaftaran Mentor
 * POST /api/admin/mentor-applications/:id/approve
 */
export async function approveMentorApplication(req, res, next) {
  const id = parseInt(req.params.id, 10);
  const reviewerId = req.user.id;

  if (isNaN(id)) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'ID pendaftaran Mentor tidak valid.',
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const appRes = await client.query(
      `SELECT mp.id, mp.user_id, mp.approval_status, u.email_verified_at, u.phone_verified_at
       FROM mentor_profiles mp
       JOIN users u ON u.id = mp.user_id
       WHERE mp.user_id = $1 OR mp.id = $1
       FOR UPDATE OF mp`,
      [id]
    );

    if (appRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Pendaftaran Mentor tidak ditemukan.',
      });
    }

    const app = appRes.rows[0];

    // Mentor tidak pernah boleh menyetujui pendaftarannya sendiri
    if (app.user_id === reviewerId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Anda tidak diperbolehkan menyetujui pendaftaran Anda sendiri.',
      });
    }

    await client.query(
      `UPDATE mentor_profiles
       SET approval_status = 'approved',
           approved_at = NOW(),
           approved_by = $1,
           rejection_reason = NULL,
           updated_at = NOW()
       WHERE id = $2`,
      [reviewerId, app.id]
    );

    await client.query(
      `INSERT INTO mentor_approval_logs (mentor_user_id, reviewer_user_id, decision, reason)
       VALUES ($1, $2, 'approved', $3)`,
      [app.user_id, reviewerId, req.body?.note || 'Disetujui oleh pengelola RPLearn']
    );

    // Akun hanya menjadi 'active' jika email & telepon juga sudah diverifikasi
    const accountStatus = await syncUserAccountStatus(app.user_id, client);

    await notifyMentorApprovalDecision({ mentorId: app.user_id, decision: 'approved' }, client);

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      status: 'success',
      message:
        accountStatus === 'active'
          ? 'Pendaftaran Mentor disetujui dan akun kini aktif.'
          : 'Pendaftaran Mentor disetujui. Akun akan aktif otomatis setelah verifikasi email dan OTP telepon selesai.',
      data: {
        mentor_user_id: app.user_id,
        approval_status: 'approved',
        account_status: accountStatus,
        approved_by: reviewerId,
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
 * Menolak pendaftaran Mentor dengan alasan wajib
 * POST /api/admin/mentor-applications/:id/reject
 */
export async function rejectMentorApplication(req, res, next) {
  const id = parseInt(req.params.id, 10);
  const reviewerId = req.user.id;
  const reason = String(req.body?.rejection_reason || req.body?.reason || '').trim();

  if (isNaN(id)) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'ID pendaftaran Mentor tidak valid.',
    });
  }

  if (reason.length < 5) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Alasan penolakan wajib diisi (minimal 5 karakter).',
      errors: { rejection_reason: ['Alasan penolakan minimal 5 karakter'] },
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const appRes = await client.query(
      `SELECT mp.id, mp.user_id
       FROM mentor_profiles mp
       WHERE mp.user_id = $1 OR mp.id = $1
       FOR UPDATE OF mp`,
      [id]
    );

    if (appRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Pendaftaran Mentor tidak ditemukan.',
      });
    }

    const app = appRes.rows[0];

    await client.query(
      `UPDATE mentor_profiles
       SET approval_status = 'rejected',
           approved_at = NOW(),
           approved_by = $1,
           rejection_reason = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [reviewerId, reason, app.id]
    );

    await client.query(
      `INSERT INTO mentor_approval_logs (mentor_user_id, reviewer_user_id, decision, reason)
       VALUES ($1, $2, 'rejected', $3)`,
      [app.user_id, reviewerId, reason]
    );

    const accountStatus = await syncUserAccountStatus(app.user_id, client);

    await notifyMentorApprovalDecision({ mentorId: app.user_id, decision: 'rejected', reason }, client);

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Pendaftaran Mentor berhasil ditolak.',
      data: {
        mentor_user_id: app.user_id,
        approval_status: 'rejected',
        account_status: accountStatus,
        rejection_reason: reason,
        reviewed_by: reviewerId,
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
