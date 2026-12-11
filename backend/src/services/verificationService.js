import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import {
  sha256,
  generateSecureToken,
  generateSecureOtp,
  timingSafeEqualHex,
} from './cryptoService.js';
import { sendVerificationEmail, sendPhoneOtp } from './notificationService.js';

/**
 * Sinkronisasi status akun (single source of truth):
 * - Pelajar: aktif setelah email diverifikasi.
 * - Mentor: HANYA aktif jika email diverifikasi + telepon diverifikasi + disetujui pengelola (approved).
 * - Jika Mentor ditolak (rejected), account_status = 'rejected'.
 */
export async function syncUserAccountStatus(userId, dbClient = pool) {
  const userRes = await dbClient.query(
    `SELECT u.id, u.role, u.email_verified_at, u.phone_verified_at, u.account_status,
            mp.approval_status
     FROM users u
     LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );

  if (userRes.rows.length === 0) return null;
  const user = userRes.rows[0];

  if (user.account_status === 'suspended') {
    return 'suspended';
  }

  let nextStatus = user.account_status;

  if (user.role === 'mentor') {
    if (user.approval_status === 'rejected') {
      nextStatus = 'rejected';
    } else if (!user.email_verified_at || !user.phone_verified_at) {
      nextStatus = 'pending_verification';
    } else if (user.approval_status === 'approved') {
      nextStatus = 'active';
    } else {
      nextStatus = 'pending_approval';
    }
  } else if (user.role === 'student') {
    nextStatus = user.email_verified_at ? 'active' : 'pending_verification';
  } else if (user.role === 'admin' || user.role === 'instructor') {
    nextStatus = 'active';
  }

  if (nextStatus !== user.account_status) {
    await dbClient.query(
      'UPDATE users SET account_status = $1, updated_at = NOW() WHERE id = $2',
      [nextStatus, userId]
    );
  }

  return nextStatus;
}

/**
 * Buat & kirim token verifikasi email baru (single-use, hashed SHA-256, expiring)
 */
export async function issueEmailVerification(user, dbClient = pool) {
  // Invalidasi token lama yang belum terpakai
  await dbClient.query(
    'UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );

  const rawToken = generateSecureToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + env.EMAIL_TOKEN_TTL_MINUTES * 60 * 1000);

  await dbClient.query(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt]
  );

  const delivery = await sendVerificationEmail({
    to: user.email,
    name: user.name,
    token: rawToken,
    expiresAt,
  });

  return { expiresAt, delivery };
}

/**
 * Verifikasi token email secara atomik
 */
export async function verifyEmailByToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 16) {
    const err = new Error('Token verifikasi email tidak valid.');
    err.status = 400;
    throw err;
  }

  const tokenHash = sha256(rawToken.trim());
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT evt.id, evt.user_id, evt.expires_at, evt.used_at,
              u.email, u.role, u.email_verified_at
       FROM email_verification_tokens evt
       JOIN users u ON u.id = evt.user_id
       WHERE evt.token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenRes.rows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Token verifikasi email tidak ditemukan atau tidak valid.');
      err.status = 400;
      throw err;
    }

    const record = tokenRes.rows[0];

    if (record.used_at) {
      await client.query('ROLLBACK');
      const err = new Error('Token verifikasi email sudah pernah digunakan.');
      err.status = 400;
      throw err;
    }

    if (record.email_verified_at) {
      await client.query('ROLLBACK');
      const err = new Error('Email akun ini sudah terverifikasi sebelumnya.');
      err.status = 400;
      throw err;
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      const err = new Error('Token verifikasi email telah kedaluwarsa. Silakan minta kirim ulang.');
      err.status = 400;
      throw err;
    }

    await client.query(
      'UPDATE email_verification_tokens SET used_at = NOW() WHERE id = $1',
      [record.id]
    );

    await client.query(
      'UPDATE users SET email_verified_at = NOW(), updated_at = NOW() WHERE id = $1',
      [record.user_id]
    );

    const accountStatus = await syncUserAccountStatus(record.user_id, client);

    await client.query('COMMIT');

    return {
      userId: record.user_id,
      email: record.email,
      role: record.role,
      accountStatus,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Buat & kirim OTP nomor telepon (6 digit CSPRNG, hashed SHA-256, max attempts)
 */
export async function issuePhoneOtp(user, dbClient = pool) {
  if (!user.phone) {
    const err = new Error('Nomor telepon tidak terdaftar pada akun ini.');
    err.status = 400;
    throw err;
  }

  // Invalidasi OTP lama yang belum dipakai
  await dbClient.query(
    'UPDATE phone_otp_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );

  const rawOtp = generateSecureOtp(6);
  const otpHash = sha256(rawOtp);
  const expiresAt = new Date(Date.now() + env.OTP_TTL_MINUTES * 60 * 1000);

  await dbClient.query(
    `INSERT INTO phone_otp_codes (user_id, phone, otp_hash, attempts, max_attempts, expires_at)
     VALUES ($1, $2, $3, 0, $4, $5)`,
    [user.id, user.phone, otpHash, env.OTP_MAX_ATTEMPTS, expiresAt]
  );

  const delivery = await sendPhoneOtp({
    phone: user.phone,
    name: user.name,
    otp: rawOtp,
    expiresAt,
  });

  return { expiresAt, delivery };
}

/**
 * Verifikasi kode OTP nomor telepon dengan pembatasan percobaan & kedaluwarsa
 */
export async function verifyPhoneOtpCode({ email, userId, otp }) {
  if (!otp || !/^\d{6}$/.test(String(otp).trim())) {
    const err = new Error('Kode OTP harus berupa 6 digit angka.');
    err.status = 400;
    throw err;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    let userQuery;
    if (userId) {
      userQuery = await client.query(
        'SELECT id, email, phone, role, phone_verified_at FROM users WHERE id = $1 FOR UPDATE',
        [userId]
      );
    } else if (email) {
      userQuery = await client.query(
        'SELECT id, email, phone, role, phone_verified_at FROM users WHERE email = $1 FOR UPDATE',
        [String(email).trim().toLowerCase()]
      );
    } else {
      await client.query('ROLLBACK');
      const err = new Error('Identitas pengguna (email atau sesi login) wajib disertakan.');
      err.status = 400;
      throw err;
    }

    if (userQuery.rows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Akun pengguna tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const user = userQuery.rows[0];

    if (user.phone_verified_at) {
      await client.query('ROLLBACK');
      const err = new Error('Nomor telepon akun ini sudah terverifikasi sebelumnya.');
      err.status = 400;
      throw err;
    }

    const otpRes = await client.query(
      `SELECT id, otp_hash, attempts, max_attempts, expires_at, used_at
       FROM phone_otp_codes
       WHERE user_id = $1 AND used_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [user.id]
    );

    if (otpRes.rows.length === 0) {
      await client.query('ROLLBACK');
      const err = new Error('Kode OTP aktif tidak ditemukan. Silakan minta kirim ulang OTP.');
      err.status = 400;
      throw err;
    }

    const otpRecord = otpRes.rows[0];

    if (new Date(otpRecord.expires_at).getTime() < Date.now()) {
      await client.query('UPDATE phone_otp_codes SET used_at = NOW() WHERE id = $1', [otpRecord.id]);
      await client.query('COMMIT');
      const err = new Error('Kode OTP telah kedaluwarsa. Silakan minta kirim ulang OTP.');
      err.status = 400;
      throw err;
    }

    if (otpRecord.attempts >= otpRecord.max_attempts) {
      await client.query('ROLLBACK');
      const err = new Error('Batas percobaan OTP telah terlampaui. Silakan minta kode OTP baru.');
      err.status = 429;
      throw err;
    }

    const candidateHash = sha256(String(otp).trim());
    const isMatch = timingSafeEqualHex(candidateHash, otpRecord.otp_hash);

    if (!isMatch) {
      const nextAttempts = otpRecord.attempts + 1;
      await client.query('UPDATE phone_otp_codes SET attempts = $1 WHERE id = $2', [
        nextAttempts,
        otpRecord.id,
      ]);
      await client.query('COMMIT');

      const remaining = Math.max(0, otpRecord.max_attempts - nextAttempts);
      const err = new Error(
        remaining > 0
          ? `Kode OTP tidak sesuai. Sisa percobaan: ${remaining}.`
          : 'Batas percobaan OTP telah terlampaui. Silakan minta kode OTP baru.'
      );
      err.status = remaining > 0 ? 400 : 429;
      throw err;
    }

    await client.query('UPDATE phone_otp_codes SET used_at = NOW() WHERE id = $1', [otpRecord.id]);
    await client.query(
      'UPDATE users SET phone_verified_at = NOW(), updated_at = NOW() WHERE id = $1',
      [user.id]
    );

    const accountStatus = await syncUserAccountStatus(user.id, client);

    await client.query('COMMIT');

    return {
      userId: user.id,
      phone: user.phone,
      role: user.role,
      accountStatus,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  } finally {
    client.release();
  }
}
