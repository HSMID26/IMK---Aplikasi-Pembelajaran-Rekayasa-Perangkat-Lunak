import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';

/**
 * Matriks permission berbasis role untuk operasi administratif / sensitif
 */
const ROLE_PERMISSIONS = {
  admin: new Set([
    'mentor:review',
    'mentor:approve',
    'mentor:reject',
    'mentor:view_document',
  ]),
  mentor: new Set([
    'invitation:create',
    'invitation:manage',
    'student:view_assigned',
  ]),
  instructor: new Set([
    'invitation:create',
    'invitation:manage',
    'student:view_assigned',
  ]),
  student: new Set([
    'learning:access',
    'exam:take',
    'chatbot:use',
  ]),
};

/**
 * Middleware untuk memverifikasi JWT Bearer Token.
 * Identitas pengguna SELALU diambil dari token yang diverifikasi, bukan dari req.body/query.
 */
export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      status: 'error',
      message: 'Akses ditolak: Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.',
    });
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    req.user = decoded; // { id, email, role }
    next();
  } catch {
    return res.status(403).json({
      success: false,
      status: 'error',
      message: 'Akses ditolak: Token autentikasi tidak valid atau sudah kedaluwarsa.',
    });
  }
}

/**
 * Middleware opsional: jika token disertakan, proses user; jika tidak, tetap lanjutkan sebagai guest
 */
export function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (token) {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      req.user = decoded;
    } catch {
      req.user = null;
    }
  } else {
    req.user = null;
  }
  next();
}

/**
 * Memastikan akun pengguna benar-benar AKTIF secara live dari database.
 * - Pelajar wajib email_verified_at terisi dan account_status = 'active'.
 * - Mentor wajib email_verified_at + phone_verified_at + approval_status = 'approved' + account_status = 'active'.
 */
export async function requireActiveAccount(req, res, next) {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Autentikasi diperlukan.',
      });
    }

    const result = await query(
      `SELECT u.id, u.email, u.role, u.account_status, u.email_verified_at, u.phone_verified_at,
              mp.approval_status, mp.mentor_type, sp.student_type, sp.mentor_id
       FROM users u
       LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Akun pengguna tidak ditemukan.',
      });
    }

    const account = result.rows[0];
    // Sinkronkan role live dari DB (cegah token stale / manipulasi role)
    req.user.role = account.role;
    req.user.account_status = account.account_status;
    req.user.mentor_id = account.mentor_id || null;
    req.user.mentor_type = account.mentor_type || null;
    req.user.student_type = account.student_type || null;

    if (account.role === 'mentor') {
      if (!account.email_verified_at) {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Email Mentor belum diverifikasi. Silakan verifikasi email terlebih dahulu.',
        });
      }
      if (!account.phone_verified_at) {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Nomor telepon Mentor belum diverifikasi melalui OTP.',
        });
      }
      if (account.approval_status === 'rejected' || account.account_status === 'rejected') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Pendaftaran akun Mentor Anda ditolak oleh pengelola RPLearn.',
        });
      }
      if (account.approval_status !== 'approved' || account.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Akun Mentor masih menunggu persetujuan pengelola RPLearn.',
        });
      }
    } else if (account.role === 'student') {
      if (!account.email_verified_at || account.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Akun Pelajar belum aktif. Silakan verifikasi email Anda terlebih dahulu.',
        });
      }
    } else if (account.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akun Anda tidak aktif atau ditangguhkan.',
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * RBAC Middleware: membatasi akses hanya untuk role yang diizinkan
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Autentikasi diperlukan.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akses ditolak: Role Anda tidak memiliki izin untuk mengakses sumber daya ini.',
      });
    }

    next();
  };
}

/**
 * Permission-based Authorization Middleware (misal: 'mentor:approve')
 */
export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Autentikasi diperlukan.',
      });
    }

    const perms = ROLE_PERMISSIONS[req.user.role];
    if (!perms || !perms.has(permission)) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akses ditolak: Anda tidak memiliki izin khusus untuk tindakan ini.',
      });
    }

    next();
  };
}

/**
 * Ownership Authorization: Memastikan :studentId benar-benar terhubung dengan Mentor yang sedang login.
 * Mencegah akses data lintas Mentor.
 */
export async function requireMentorOwnership(req, res, next) {
  try {
    const mentorId = req.user.id;
    const studentId = parseInt(req.params.studentId, 10);

    if (isNaN(studentId)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'ID Pelajar tidak valid.',
      });
    }

    const ownershipCheck = await query(
      `SELECT sp.user_id
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       WHERE sp.user_id = $1 AND sp.mentor_id = $2 AND u.role = 'student'`,
      [studentId, mentorId]
    );

    if (ownershipCheck.rows.length === 0) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akses ditolak: Pelajar tidak ditemukan atau tidak terhubung dengan akun Mentor Anda.',
      });
    }

    req.targetStudentId = studentId;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Ownership Authorization: Memastikan Pelajar hanya dapat mengakses resource miliknya sendiri.
 * Menolak manipulasi user_id/studentId dari params, query, atau body.
 */
export function requireStudentOwnership(paramName = 'studentId') {
  return (req, res, next) => {
    const authUserId = req.user?.id;
    const requestedParamId = req.params[paramName] ? parseInt(req.params[paramName], 10) : null;
    const requestedBodyUserId = req.body?.user_id ? parseInt(req.body.user_id, 10) : null;
    const requestedQueryUserId = req.query?.user_id ? parseInt(req.query.user_id, 10) : null;

    if (
      (requestedParamId !== null && requestedParamId !== authUserId) ||
      (requestedBodyUserId !== null && requestedBodyUserId !== authUserId) ||
      (requestedQueryUserId !== null && requestedQueryUserId !== authUserId)
    ) {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akses ditolak: Anda tidak diperbolehkan mengakses atau memanipulasi data pengguna lain.',
      });
    }

    next();
  };
}

export { authenticateToken as authenticate, authenticateToken as authenticateJWT };
