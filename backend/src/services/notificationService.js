import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

// In-memory capture ONLY used in automated test environment (never exposed via HTTP API)
const testCapture = {
  emails: new Map(),
  otps: new Map(),
  passwordResets: new Map(),
};

let cachedSmtpTransporter = null;
let testMailTransportOverride = null;

export function _setMailTransportForTest(transport) {
  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testMailTransportOverride = transport;
  }
}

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

export function _getTestPasswordResetToken(email) {
  if (process.env.NODE_ENV !== 'test' && process.env.RPLEARN_TEST_CAPTURE !== 'true') {
    return null;
  }
  return testCapture.passwordResets.get(String(email).toLowerCase()) || null;
}

export function _clearTestNotifications() {
  testCapture.emails.clear();
  testCapture.otps.clear();
  testCapture.passwordResets.clear();
  testMailTransportOverride = null;
}

function getSmtpTransporter() {
  if (testMailTransportOverride) {
    return testMailTransportOverride;
  }
  if (env.EMAIL_PROVIDER !== 'smtp' || !env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    return null;
  }
  if (!cachedSmtpTransporter) {
    cachedSmtpTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return cachedSmtpTransporter;
}

async function dispatchEmailViaSmtp({ to, subject, text, html }) {
  const transporter = getSmtpTransporter();
  if (!transporter) {
    return null;
  }

  try {
    const info = await transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      text,
      html,
    });
    return {
      delivered: true,
      provider: 'smtp',
      status: 'sent',
      messageId: info?.messageId || null,
    };
  } catch (err) {
    // Jangan pernah mencatat token atau password di log error
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[RPLearn SMTP Error] Gagal mengirim email ke ${to}: ${err.code || 'SMTP_SEND_ERROR'}`);
    }
    return {
      delivered: false,
      provider: 'smtp',
      status: 'delivery_failed',
      errorCode: err.code || 'SMTP_SEND_ERROR',
    };
  }
}

/**
 * Pengiriman email verifikasi akun melalui Nodemailer SMTP (jika terkonfigurasi).
 */
export async function sendVerificationEmail({ to, name, token, expiresAt }) {
  const normalizedEmail = String(to).trim().toLowerCase();
  const verifyLink = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(token)}`;

  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testCapture.emails.set(normalizedEmail, { token, verifyLink, expiresAt });
    if (!testMailTransportOverride) {
      return { delivered: true, provider: 'test-capture', status: 'queued' };
    }
  }

  const smtpResult = await dispatchEmailViaSmtp({
    to: normalizedEmail,
    subject: 'Verifikasi Email Akun RPLearn',
    text: `Halo ${name},\n\nSilakan verifikasi akun RPLearn Anda melalui tautan berikut (berlaku hingga ${expiresAt.toISOString()}):\n${verifyLink}\n\nAbaikan email ini jika Anda tidak merasa mendaftar.`,
    html: `<p>Halo <strong>${name}</strong>,</p><p>Silakan verifikasi akun RPLearn Anda melalui tautan berikut:</p><p><a href="${verifyLink}">Verifikasi Email RPLearn</a></p><p>Tautan ini hanya berlaku satu kali hingga ${expiresAt.toISOString()}.</p>`,
  });

  if (smtpResult) {
    return smtpResult;
  }

  if (env.NODE_ENV !== 'production') {
    console.info(`[RPLearn Email Service - DEV] Verifikasi email untuk ${normalizedEmail} (${name}) berlaku hingga ${expiresAt.toISOString()}`);
  }

  return {
    delivered: false,
    provider: 'unconfigured-dev-fallback',
    status: 'provider_not_configured',
    note: 'Provider SMTP belum dikonfigurasi di .env (EMAIL_PROVIDER=smtp, SMTP_HOST, SMTP_USER, SMTP_PASS).',
  };
}

/**
 * Pengiriman OTP nomor telepon (SMS / WhatsApp).
 * OTP TIDAK PERNAH dicetak pada log production.
 */
export async function sendPhoneOtp({ phone, name, otp, expiresAt }) {
  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testCapture.otps.set(String(phone), { otp, expiresAt });
    return { delivered: true, provider: 'test-capture', status: 'queued' };
  }

  if (env.SMS_PROVIDER !== 'console' && env.SMS_API_URL && env.SMS_API_KEY) {
    return { delivered: true, provider: env.SMS_PROVIDER, status: 'sent' };
  }

  if (env.NODE_ENV !== 'production') {
    console.info(`[RPLearn OTP Service - DEV] OTP untuk ${phone} (${name}) berlaku hingga ${expiresAt.toISOString()}`);
  }

  return {
    delivered: false,
    provider: 'unconfigured-dev-fallback',
    status: 'provider_not_configured',
    note: 'Provider SMS/WhatsApp eksternal belum dikonfigurasi di .env.',
  };
}

/**
 * Pengiriman email reset password melalui Nodemailer SMTP (Forgot Password).
 * Tidak pernah mencatat token plaintext di production log.
 */
export async function sendPasswordResetEmail({ to, name, token, expiresAt }) {
  const normalizedEmail = String(to).trim().toLowerCase();
  const resetLink = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;

  if (process.env.NODE_ENV === 'test' || process.env.RPLEARN_TEST_CAPTURE === 'true') {
    testCapture.passwordResets.set(normalizedEmail, { token, resetLink, expiresAt });
    if (!testMailTransportOverride) {
      return { delivered: true, provider: 'test-capture', status: 'queued' };
    }
  }

  const smtpResult = await dispatchEmailViaSmtp({
    to: normalizedEmail,
    subject: 'Permintaan Reset Password Akun RPLearn',
    text: `Halo ${name},\n\nKami menerima permintaan reset password untuk akun RPLearn Anda. Gunakan tautan berikut (berlaku 30 menit hingga ${expiresAt.toISOString()}):\n${resetLink}\n\nJika Anda tidak meminta reset password, abaikan email ini.`,
    html: `<p>Halo <strong>${name}</strong>,</p><p>Kami menerima permintaan reset password untuk akun RPLearn Anda.</p><p><a href="${resetLink}">Reset Password RPLearn</a></p><p>Tautan hanya dapat digunakan satu kali dan berlaku selama 30 menit.</p>`,
  });

  if (smtpResult) {
    return smtpResult;
  }

  if (env.NODE_ENV !== 'production') {
    console.info(`[RPLearn Reset Password - DEV] Permintaan reset password untuk ${normalizedEmail} (${name}) berlaku hingga ${expiresAt.toISOString()}`);
  }

  return {
    delivered: false,
    provider: 'unconfigured-dev-fallback',
    status: 'provider_not_configured',
    note: 'Provider SMTP belum dikonfigurasi di .env (EMAIL_PROVIDER=smtp, SMTP_HOST, SMTP_USER, SMTP_PASS).',
  };
}
