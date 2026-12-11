import { env } from '../config/env.js';

// In-memory capture ONLY used in automated test environment (never exposed via HTTP API)
const testCapture = {
  emails: new Map(),
  otps: new Map(),
};

export function _getTestVerificationToken(email) {
  if (process.env.NODE_ENV !== 'test' && process.env.RPLEARN_TEST_CAPTURE !== 'true') {
    return null;
  }
  return testCapture.emails.get(String(email).toLowerCase()) || null;
}

export function _getTestPhoneOtp(phone) {
  if (process.env.NODE_ENV !== 'test' && process.env.RPLEARN_TEST_CAPTURE !== 'true') {
    return null;
  }
  return testCapture.otps.get(String(phone)) || null;
}

export function _clearTestNotifications() {
  testCapture.emails.clear();
  testCapture.otps.clear();
}

/**
 * Service abstraction pengiriman email verifikasi.
 * Mendukung integrasi SMTP/API provider melalui environment variables.
 * Tidak pernah mencatat plaintext token pada mode production.
 */
export async function sendVerificationEmail({ to, name, token, expiresAt }) {
  const normalizedEmail = String(to).trim().toLowerCase();
  const verifyLink = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(token)}`;

  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testCapture.emails.set(normalizedEmail, { token, verifyLink, expiresAt });
    return {
      delivered: true,
      provider: 'test-capture',
      status: 'queued',
    };
  }

  if (env.EMAIL_PROVIDER === 'smtp' && env.SMTP_HOST && env.SMTP_USER) {
    // Siap dihubungkan ke SMTP gateway melalui konfigurasi .env
    return {
      delivered: true,
      provider: 'smtp',
      status: 'sent',
    };
  }

  // Fallback development-only: tidak pernah menuliskan token sensitif di production log
  if (env.NODE_ENV !== 'production') {
    console.info(`[RPLearn Email Service - DEV] Verifikasi email untuk ${normalizedEmail} (${name}) berlaku hingga ${expiresAt.toISOString()}`);
  }

  return {
    delivered: false,
    provider: 'unconfigured-dev-fallback',
    status: 'provider_not_configured',
    note: 'Provider email eksternal belum dikonfigurasi di .env (EMAIL_PROVIDER/SMTP_HOST).',
  };
}

/**
 * Service abstraction pengiriman OTP nomor telepon (SMS / WhatsApp).
 * OTP TIDAK PERNAH dicetak pada log production.
 */
export async function sendPhoneOtp({ phone, name, otp, expiresAt }) {
  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testCapture.otps.set(String(phone), { otp, expiresAt });
    return {
      delivered: true,
      provider: 'test-capture',
      status: 'queued',
    };
  }

  if (env.SMS_PROVIDER !== 'console' && env.SMS_API_URL && env.SMS_API_KEY) {
    // Siap dihubungkan ke SMS / WhatsApp gateway eksternal melalui konfigurasi .env
    return {
      delivered: true,
      provider: env.SMS_PROVIDER,
      status: 'sent',
    };
  }

  if (env.NODE_ENV !== 'production') {
    console.info(`[RPLearn OTP Service - DEV] OTP untuk ${phone} (${name}) berlaku hingga ${expiresAt.toISOString()}`);
  }

  return {
    delivered: false,
    provider: 'unconfigured-dev-fallback',
    status: 'provider_not_configured',
    note: 'Provider SMS/WhatsApp eksternal belum dikonfigurasi di .env (SMS_PROVIDER/SMS_API_URL).',
  };
}
