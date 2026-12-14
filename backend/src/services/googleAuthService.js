import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';

const ALLOWED_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

let oauthClient = null;
let testVerifierOverride = null;

export function _setGoogleVerifierForTest(verifierFn) {
  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testVerifierOverride = verifierFn;
  }
}

export function isGoogleOAuthConfigured() {
  return Boolean(env.GOOGLE_CLIENT_ID);
}

/**
 * Verifikasi Google ID Token secara kriptografis di sisi backend:
 * - Signature (Google JWKS via google-auth-library)
 * - Audience (aud === GOOGLE_CLIENT_ID)
 * - Issuer (accounts.google.com / https://accounts.google.com)
 * - Expiry (exp > now)
 * - Email verified (email_verified === true)
 */
export async function verifyGoogleIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.trim().length < 20) {
    const err = new Error('Google ID token tidak valid.');
    err.status = 400;
    throw err;
  }

  let payload;

  if (testVerifierOverride) {
    payload = await testVerifierOverride(idToken.trim());
  } else {
    if (!env.GOOGLE_CLIENT_ID) {
      const err = new Error('Google OAuth belum dikonfigurasi di server (GOOGLE_CLIENT_ID belum disetel).');
      err.status = 503;
      throw err;
    }

    if (!oauthClient) {
      oauthClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);
    }

    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken: idToken.trim(),
        audience: env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch {
      const err = new Error('Google ID token tidak valid atau telah kedaluwarsa.');
      err.status = 401;
      throw err;
    }
  }

  if (!payload || !payload.sub || !payload.email) {
    const err = new Error('Payload Google ID token tidak lengkap.');
    err.status = 401;
    throw err;
  }

  if (!ALLOWED_ISSUERS.has(payload.iss)) {
    const err = new Error('Issuer Google ID token tidak valid.');
    err.status = 401;
    throw err;
  }

  const expectedAud = env.GOOGLE_CLIENT_ID || payload._testExpectedAud;
  if (expectedAud && payload.aud !== expectedAud) {
    const err = new Error('Audience Google ID token tidak cocok.');
    err.status = 401;
    throw err;
  }

  if (payload.exp && payload.exp * 1000 < Date.now()) {
    const err = new Error('Google ID token telah kedaluwarsa.');
    err.status = 401;
    throw err;
  }

  if (payload.email_verified !== true) {
    const err = new Error('Email akun Google belum terverifikasi. Tidak dapat digunakan untuk login atau penautan akun.');
    err.status = 403;
    throw err;
  }

  return {
    googleSub: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: payload.name || payload.email.split('@')[0],
    picture: payload.picture || null,
  };
}

/**
 * Autentikasi & penautan aman akun Google ke akun RPLearn existing:
 * - Tidak pernah mempercayai email/role dari payload frontend tanpa verifikasi ID token.
 * - Mencegah account takeover: hanya menautkan akun existing jika email_verified=true di Google
 *   DAN akun belum tertaut ke google_sub lain.
 * - Tidak pernah mengizinkan penggantian role melalui OAuth.
 * - Tetap menegakkan syarat aktivasi akun (Mentor wajib OTP+approved; Pelajar wajib active).
 */
export async function authenticateWithGoogleToken(idToken) {
  const googleProfile = await verifyGoogleIdToken(idToken);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Cek berdasarkan google_sub terlebih dahulu
    let userRes = await client.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.avatar_url, u.google_sub, u.auth_provider,
              u.email_verified_at, u.phone_verified_at, u.account_status,
              mp.approval_status, mp.rejection_reason
       FROM users u
       LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
       WHERE u.google_sub = $1
       FOR UPDATE OF u`,
      [googleProfile.googleSub]
    );

    let user = userRes.rows[0] || null;
    let linkedNow = false;

    // 2. Jika belum tertaut via google_sub, cari berdasarkan email terverifikasi
    if (!user) {
      const byEmailRes = await client.query(
        `SELECT u.id, u.name, u.email, u.phone, u.role, u.avatar_url, u.google_sub, u.auth_provider,
                u.email_verified_at, u.phone_verified_at, u.account_status,
                mp.approval_status, mp.rejection_reason
         FROM users u
         LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
         WHERE u.email = $1
         FOR UPDATE OF u`,
        [googleProfile.email]
      );

      if (byEmailRes.rows.length === 0) {
        await client.query('ROLLBACK');
        const err = new Error(
          'Akun RPLearn dengan email Google ini belum terdaftar. Silakan registrasi terlebih dahulu sesuai peran (Pelajar dengan undangan Mentor atau Mentor).'
        );
        err.status = 404;
        throw err;
      }

      const candidate = byEmailRes.rows[0];

      // Cegah account takeover jika akun sudah tertaut ke Google sub berbeda
      if (candidate.google_sub && candidate.google_sub !== googleProfile.googleSub) {
        await client.query('ROLLBACK');
        const err = new Error('Akun ini sudah tertaut dengan identitas Google lain.');
        err.status = 409;
        throw err;
      }

      // Cegah account takeover jika akun local belum memverifikasi email sebelumnya (kecuali student pending yang emailnya cocok? Tidak: untuk keamanan maksimal, akun existing harus sudah email_verified_at terisi!)
      if (!candidate.email_verified_at) {
        await client.query('ROLLBACK');
        const err = new Error('Verifikasi email akun RPLearn Anda terlebih dahulu sebelum menautkan Login dengan Google.');
        err.status = 403;
        throw err;
      }

      await client.query(
        `UPDATE users
         SET google_sub = $1,
             auth_provider = CASE WHEN auth_provider = 'local' THEN 'local+google' ELSE auth_provider END,
             avatar_url = COALESCE(avatar_url, $2),
             updated_at = NOW()
         WHERE id = $3`,
        [googleProfile.googleSub, googleProfile.picture, candidate.id]
      );

      user = { ...candidate, google_sub: googleProfile.googleSub };
      linkedNow = true;
    }

    // 3. Tegakkan status aktivasi akun & role existing (tidak pernah mengubah role lewat OAuth)
    if (user.role === 'mentor') {
      if (!user.email_verified_at || !user.phone_verified_at || user.approval_status !== 'approved' || user.account_status !== 'active') {
        await client.query('ROLLBACK');
        const err = new Error('Akun Mentor belum aktif (memerlukan verifikasi email, OTP telepon, dan persetujuan pengelola).');
        err.status = 403;
        throw err;
      }
    } else if (user.account_status !== 'active') {
      await client.query('ROLLBACK');
      const err = new Error('Akun Anda belum aktif atau ditangguhkan.');
      err.status = 403;
      throw err;
    }

    await client.query('COMMIT');

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar_url: user.avatar_url || googleProfile.picture,
        account_status: user.account_status,
        google_linked: true,
      },
      token,
      account_linked: linkedNow,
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
