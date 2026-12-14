import { Router } from 'express';
import {
  register,
  registerMentorTeacher,
  registerMentorLecturer,
  registerStudentSchool,
  registerStudentUniversity,
  login,
  getProfile,
  updateProfile,
  logout,
  verifyEmail,
  resendVerification,
  verifyPhone,
  resendOtp,
  changePassword,
  forgotPassword,
  resetPassword,
  getGoogleAuthConfig,
  loginWithGoogle,
} from '../controllers/authController.js';
import { authenticateToken, requireActiveAccount } from '../middleware/auth.js';
import { uploadIdentityDocument } from '../middleware/upload.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `${req.ip}:${req.path}:${(req.body?.email || '').toLowerCase()}`,
  message: 'Terlalu banyak percobaan autentikasi. Silakan coba lagi nanti.',
});

const verificationResendLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `${req.ip}:resend:${(req.body?.email || '').toLowerCase()}`,
  message: 'Terlalu sering mengirim ulang verifikasi/OTP. Silakan tunggu beberapa menit.',
});

// Legacy register (tetap dipertahankan untuk kompatibilitas backward)
router.post('/register', register);

// Registrasi Role Mentor (Guru & Dosen) dengan upload dokumen identitas privat
router.post('/register/mentor/teacher', uploadIdentityDocument, registerMentorTeacher);
router.post('/register/mentor/lecturer', uploadIdentityDocument, registerMentorLecturer);

// Registrasi Role Pelajar (Siswa & Mahasiswa) wajib undangan Mentor
router.post('/register/student/school', registerStudentSchool);
router.post('/register/student/university', registerStudentUniversity);

// Autentikasi & Sesi
router.post('/login', authRateLimiter, login);
router.get('/google/config', getGoogleAuthConfig);
router.post('/google', authRateLimiter, loginWithGoogle);
router.post('/logout', authenticateToken, logout);
router.get('/me', authenticateToken, getProfile);
router.put('/profile', authenticateToken, requireActiveAccount, updateProfile);
router.post('/change-password', authenticateToken, requireActiveAccount, changePassword);

// Verifikasi Email, OTP Telepon & Reset Password
router.post('/verify-email', verifyEmail);
router.post('/resend-verification', verificationResendLimiter, resendVerification);
router.post('/verify-phone', authRateLimiter, verifyPhone);
router.post('/resend-otp', verificationResendLimiter, resendOtp);
router.post('/forgot-password', verificationResendLimiter, forgotPassword);
router.post('/reset-password', authRateLimiter, resetPassword);

export default router;
