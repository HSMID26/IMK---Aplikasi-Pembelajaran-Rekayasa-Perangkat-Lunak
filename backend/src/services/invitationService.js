import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import {
  sha256,
  generateSecureToken,
  generateInvitationCode,
} from './cryptoService.js';

/**
 * Buat undangan baru oleh Mentor aktif.
 * Token disimpan sebagai SHA-256 hash; kode unik format RPL-XXXX-XXXX.
 */
export async function createMentorInvitation({ mentorId, studentEmail = null, expiresInDays = null }) {
  const ttlDays = Math.min(Math.max(parseInt(expiresInDays, 10) || env.INVITATION_DEFAULT_TTL_DAYS, 1), 30);
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const normalizedStudentEmail = studentEmail ? String(studentEmail).trim().toLowerCase() : null;

  let code = generateInvitationCode();
  const rawToken = generateSecureToken(24);
  const tokenHash = sha256(rawToken);

  // Retry sederhana jika terjadi kolisi kode
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const insertRes = await pool.query(
        `INSERT INTO mentor_invitations (mentor_id, code, token_hash, student_email, status, expires_at)
         VALUES ($1, $2, $3, $4, 'pending', $5)
         RETURNING id, mentor_id, code, student_email, status, expires_at, created_at`,
        [mentorId, code, tokenHash, normalizedStudentEmail, expiresAt]
      );

      const inv = insertRes.rows[0];
      return {
        id: inv.id,
        code: inv.code,
        invitation_link: `${env.FRONTEND_URL}/register/student?code=${encodeURIComponent(inv.code)}`,
        student_email: inv.student_email,
        status: inv.status,
        expires_at: inv.expires_at,
        created_at: inv.created_at,
      };
    } catch (err) {
      if (err.code === '23505') {
        code = generateInvitationCode();
        continue;
      }
      throw err;
    }
  }

  const err = new Error('Gagal menghasilkan kode undangan unik. Silakan coba lagi.');
  err.status = 500;
  throw err;
}

/**
 * Validasi publik kode undangan sebelum Pelajar mengisi form registrasi.
 * Memastikan kode ada, belum dipakai, belum dicabut, belum kedaluwarsa, dan Mentor masih aktif.
 */
export async function validateInvitationCode(rawCodeOrToken) {
  if (!rawCodeOrToken || typeof rawCodeOrToken !== 'string') {
    const err = new Error('Kode undangan wajib diisi.');
    err.status = 400;
    throw err;
  }

  const trimmed = rawCodeOrToken.trim();
  const upperCode = trimmed.toUpperCase();
  const tokenHash = sha256(trimmed);

  const res = await pool.query(
    `SELECT inv.id, inv.mentor_id, inv.code, inv.student_email, inv.status, inv.expires_at,
            u.name AS mentor_name, u.account_status AS mentor_account_status,
            u.email_verified_at AS mentor_email_verified_at,
            u.phone_verified_at AS mentor_phone_verified_at,
            mp.mentor_type, mp.approval_status AS mentor_approval_status,
            COALESCE(mp.school_name, mp.university_name) AS institution_name
     FROM mentor_invitations inv
     JOIN users u ON u.id = inv.mentor_id
     LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
     WHERE inv.code = $1 OR inv.token_hash = $2
     LIMIT 1`,
    [upperCode, tokenHash]
  );

  if (res.rows.length === 0) {
    const err = new Error('Kode undangan tidak ditemukan.');
    err.status = 404;
    throw err;
  }

  const inv = res.rows[0];

  if (inv.status === 'used') {
    const err = new Error('Kode undangan sudah pernah digunakan.');
    err.status = 400;
    throw err;
  }

  if (inv.status === 'revoked') {
    const err = new Error('Kode undangan telah dicabut oleh Mentor.');
    err.status = 400;
    throw err;
  }

  if (inv.status === 'expired' || new Date(inv.expires_at).getTime() < Date.now()) {
    if (inv.status === 'pending') {
      await pool.query("UPDATE mentor_invitations SET status = 'expired' WHERE id = $1", [inv.id]);
    }
    const err = new Error('Kode undangan telah kedaluwarsa.');
    err.status = 400;
    throw err;
  }

  const isMentorActive =
    inv.mentor_account_status === 'active' &&
    inv.mentor_email_verified_at !== null &&
    inv.mentor_phone_verified_at !== null &&
    inv.mentor_approval_status === 'approved';

  if (!isMentorActive) {
    const err = new Error('Mentor pemilik undangan saat ini tidak aktif atau belum disetujui.');
    err.status = 400;
    throw err;
  }

  return {
    code: inv.code,
    status: inv.status,
    expires_at: inv.expires_at,
    student_email: inv.student_email,
    mentor: {
      name: inv.mentor_name,
      mentor_type: inv.mentor_type,
      institution_name: inv.institution_name,
    },
  };
}

/**
 * Mengunci baris undangan secara atomik (SELECT ... FOR UPDATE) di dalam transaksi registrasi Pelajar.
 * Mencegah race condition ketika dua request bersamaan memakai kode yang sama.
 */
export async function lockInvitationForRegistration(client, rawCodeOrToken, studentEmail) {
  const trimmed = String(rawCodeOrToken || '').trim();
  const upperCode = trimmed.toUpperCase();
  const tokenHash = sha256(trimmed);

  const invRes = await client.query(
    `SELECT inv.id, inv.mentor_id, inv.code, inv.student_email, inv.status, inv.expires_at,
            u.role AS mentor_role, u.account_status AS mentor_account_status,
            u.email_verified_at AS mentor_email_verified_at,
            u.phone_verified_at AS mentor_phone_verified_at,
            mp.approval_status AS mentor_approval_status
     FROM mentor_invitations inv
     JOIN users u ON u.id = inv.mentor_id
     LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
     WHERE inv.code = $1 OR inv.token_hash = $2
     FOR UPDATE OF inv`,
    [upperCode, tokenHash]
  );

  if (invRes.rows.length === 0) {
    const err = new Error('Kode undangan tidak valid atau tidak ditemukan.');
    err.status = 400;
    err.field = 'invitation_code';
    throw err;
  }

  const inv = invRes.rows[0];

  if (inv.status === 'used') {
    const err = new Error('Kode undangan sudah digunakan oleh pengguna lain.');
    err.status = 409;
    err.field = 'invitation_code';
    throw err;
  }

  if (inv.status === 'revoked') {
    const err = new Error('Kode undangan telah dicabut oleh Mentor.');
    err.status = 400;
    err.field = 'invitation_code';
    throw err;
  }

  if (inv.status === 'expired' || new Date(inv.expires_at).getTime() < Date.now()) {
    await client.query("UPDATE mentor_invitations SET status = 'expired' WHERE id = $1", [inv.id]);
    const err = new Error('Kode undangan telah kedaluwarsa.');
    err.status = 400;
    err.field = 'invitation_code';
    throw err;
  }

  if (inv.student_email && inv.student_email !== studentEmail) {
    const err = new Error('Kode undangan ini ditujukan khusus untuk alamat email yang berbeda.');
    err.status = 400;
    err.field = 'invitation_code';
    throw err;
  }

  const isMentorActive =
    inv.mentor_role === 'mentor' &&
    inv.mentor_account_status === 'active' &&
    inv.mentor_email_verified_at !== null &&
    inv.mentor_phone_verified_at !== null &&
    inv.mentor_approval_status === 'approved';

  if (!isMentorActive) {
    const err = new Error('Mentor pemilik undangan tidak aktif atau belum disetujui.');
    err.status = 400;
    err.field = 'invitation_code';
    throw err;
  }

  return inv;
}

export async function markInvitationUsed(client, invitationId, studentUserId) {
  await client.query(
    `UPDATE mentor_invitations
     SET status = 'used', used_by_user_id = $1, used_at = NOW()
     WHERE id = $2`,
    [studentUserId, invitationId]
  );
}
