import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from backend directory
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT, 10) || 3000,
  DB_HOST: process.env.DB_HOST || '127.0.0.1',
  DB_PORT: parseInt(process.env.DB_PORT, 10) || 5432,
  DB_NAME: process.env.DB_NAME || 'rplearn',
  DB_USER: process.env.DB_USER || 'postgres',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  JWT_SECRET: process.env.JWT_SECRET || 'rplearn_fallback_secret_key_change_in_production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  AI_API_KEY: process.env.AI_API_KEY || null,

  // Verification, OTP & Invitation settings
  EMAIL_TOKEN_TTL_MINUTES: parseInt(process.env.EMAIL_TOKEN_TTL_MINUTES, 10) || 60,
  OTP_TTL_MINUTES: parseInt(process.env.OTP_TTL_MINUTES, 10) || 10,
  OTP_MAX_ATTEMPTS: parseInt(process.env.OTP_MAX_ATTEMPTS, 10) || 5,
  INVITATION_DEFAULT_TTL_DAYS: parseInt(process.env.INVITATION_DEFAULT_TTL_DAYS, 10) || 7,

  // Notification provider abstraction (SMTP / WhatsApp / SMS)
  EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || 'console',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT, 10) || 587,
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'no-reply@rplearn.ac.id',

  // Google OAuth 2.0 / OpenID Connect
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_CALLBACK_URL: process.env.GOOGLE_CALLBACK_URL || '',

  // Learning Session Time Tracking
  LEARNING_SESSION_MAX_SECONDS: parseInt(process.env.LEARNING_SESSION_MAX_SECONDS, 10) || 7200,

  SMS_PROVIDER: process.env.SMS_PROVIDER || 'console',
  SMS_API_URL: process.env.SMS_API_URL || '',
  SMS_API_KEY: process.env.SMS_API_KEY || '',

  // Private storage directory for sensitive identity documents (outside public webroot)
  PRIVATE_UPLOAD_DIR: process.env.PRIVATE_UPLOAD_DIR
    ? path.resolve(process.env.PRIVATE_UPLOAD_DIR)
    : path.resolve(__dirname, '../../storage/private/identity-documents'),
  MAX_IDENTITY_DOC_SIZE_MB: parseInt(process.env.MAX_IDENTITY_DOC_SIZE_MB, 10) || 5,
};

// Validasi environment penting saat startup
export function validateEnv() {
  const warnings = [];

  if (!process.env.PORT) {
    warnings.push('PORT tidak disetel, menggunakan port default 3000');
  }
  if (!process.env.DB_NAME) {
    warnings.push('DB_NAME tidak disetel, menggunakan default "rplearn"');
  }
  if (!process.env.JWT_SECRET) {
    warnings.push('JWT_SECRET tidak disetel di .env, menggunakan default dev key');
  }

  if (warnings.length > 0 && env.NODE_ENV !== 'test') {
    warnings.forEach((warn) => console.info(`[RPLearn Config Info] ${warn}`));
  }
}
