import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, query } from '../config/db.js';
import { env } from '../config/env.js';
import { safeUnlinkFile } from '../middleware/upload.js';
import {
  validateMentorTeacherPayload,
  validateMentorLecturerPayload,
  validateStudentSchoolPayload,
  validateStudentUniversityPayload,
} from '../services/validationService.js';
import {
  issueEmailVerification,
  verifyEmailByToken,
  issuePhoneOtp,
  verifyPhoneOtpCode,
} from '../services/verificationService.js';
import {
  lockInvitationForRegistration,
  markInvitationUsed,
} from '../services/invitationService.js';
import { sha256, generateSecureToken } from '../services/cryptoService.js';
import { sendPasswordResetEmail } from '../services/notificationService.js';
import { notifyStudentJoinedInvitation } from '../services/notificationEventService.js';
import { authenticateWithGoogleToken, isGoogleOAuthConfigured } from '../services/googleAuthService.js';

function mapUniqueConstraintError(err) {
  const constraint = err.constraint || '';
  if (constraint.includes('email')) {
    return { field: 'email', message: 'Email sudah terdaftar. Silakan gunakan email lain.' };
  }
  if (constraint.includes('nuptk')) {
    return { field: 'nuptk', message: 'NUPTK sudah terdaftar pada akun lain.' };
  }
  if (constraint.includes('lecturer_identity')) {
    return { field: 'lecturer_identity_number', message: 'Nomor NIDN/NIDK sudah terdaftar pada akun lain.' };
  }
  if (constraint.includes('nip')) {
    return { field: 'nip', message: 'NIP sudah terdaftar pada akun lain.' };
  }
  if (constraint.includes('nisn')) {
    return { field: 'nisn', message: 'NISN sudah terdaftar pada akun lain.' };
  }
  if (constraint.includes('nim_nrp')) {
    return { field: 'nim', message: 'NIM/NRP sudah terdaftar pada akun lain.' };
  }
  return { field: 'general', message: 'Data unik sudah digunakan oleh akun lain.' };
}

/**
 * Legacy registration endpoint (dipertahankan untuk kompatibilitas backward dengan frontend & test existing)
 */
export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nama lengkap wajib diisi (minimal 2 karakter).',
      });
    }

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Format email tidak valid.',
      });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Kata sandi wajib diisi (minimal 6 karakter).',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        status: 'error',
        message: 'Email sudah terdaftar. Silakan gunakan email lain atau login.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const insertResult = await query(
      `INSERT INTO users (name, email, password_hash, role, email_verified_at, account_status)
       VALUES ($1, $2, $3, 'student', NOW(), 'active')
       RETURNING id, name, email, role, account_status, created_at`,
      [name.trim(), normalizedEmail, passwordHash]
    );

    const newUser = insertResult.rows[0];

    const token = jwt.sign(
      { id: newUser.id, email: newUser.email, role: newUser.role },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Registrasi akun RPLearn berhasil.',
      data: {
        user: newUser,
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Registrasi Mentor kategori Guru SMA/SMK
 * POST /api/auth/register/mentor/teacher
 */
export async function registerMentorTeacher(req, res, next) {
  const uploadedFile = req.file;
  const validation = validateMentorTeacherPayload(req.body, uploadedFile);

  if (!validation.isValid) {
    safeUnlinkFile(uploadedFile?.path);
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Validasi pendaftaran Mentor Guru gagal.',
      errors: validation.errors,
    });
  }

  const { fullName, email, phone, password, educationLevel, schoolName, nuptk, nip } = validation.data;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, role, account_status, terms_accepted_at)
       VALUES ($1, $2, $3, $4, 'mentor', 'pending_verification', NOW())
       RETURNING id, name, email, phone, role, account_status, email_verified_at, phone_verified_at, created_at`,
      [fullName, email, phone, passwordHash]
    );

    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO mentor_profiles (
         user_id, mentor_type, education_level, school_name, nuptk, nip,
         identity_document_path, identity_document_mime, identity_document_size, approval_status
       )
       VALUES ($1, 'teacher', $2, $3, $4, $5, $6, $7, $8, 'pending')`,
      [
        user.id,
        educationLevel,
        schoolName,
        nuptk,
        nip,
        uploadedFile.filename,
        uploadedFile.mimetype,
        uploadedFile.size,
      ]
    );

    const emailVerif = await issueEmailVerification(user, client);
    const phoneOtp = await issuePhoneOtp(user, client);

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Pendaftaran Mentor Guru berhasil diterima. Silakan verifikasi email, verifikasi OTP telepon, dan tunggu persetujuan pengelola RPLearn.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          full_name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          mentor_type: 'teacher',
          education_level: educationLevel,
          school_name: schoolName,
          account_status: user.account_status,
          approval_status: 'pending',
          email_verified: false,
          phone_verified: false,
          created_at: user.created_at,
        },
        verification_required: true,
        approval_required: true,
        email_verification_expires_at: emailVerif.expiresAt,
        phone_otp_expires_at: phoneOtp.expiresAt,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    safeUnlinkFile(uploadedFile?.path);

    if (err.code === '23505') {
      const mapped = mapUniqueConstraintError(err);
      return res.status(409).json({
        success: false,
        status: 'error',
        message: mapped.message,
        errors: { [mapped.field]: [mapped.message] },
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Registrasi Mentor kategori Dosen Perguruan Tinggi
 * POST /api/auth/register/mentor/lecturer
 */
export async function registerMentorLecturer(req, res, next) {
  const uploadedFile = req.file;
  const validation = validateMentorLecturerPayload(req.body, uploadedFile);

  if (!validation.isValid) {
    safeUnlinkFile(uploadedFile?.path);
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Validasi pendaftaran Mentor Dosen gagal.',
      errors: validation.errors,
    });
  }

  const {
    fullName,
    email,
    phone,
    password,
    universityName,
    studyProgram,
    lecturerIdentityType,
    lecturerIdentityNumber,
    nip,
  } = validation.data;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, role, account_status, terms_accepted_at)
       VALUES ($1, $2, $3, $4, 'mentor', 'pending_verification', NOW())
       RETURNING id, name, email, phone, role, account_status, email_verified_at, phone_verified_at, created_at`,
      [fullName, email, phone, passwordHash]
    );

    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO mentor_profiles (
         user_id, mentor_type, university_name, study_program,
         lecturer_identity_type, lecturer_identity_number, nip,
         identity_document_path, identity_document_mime, identity_document_size, approval_status
       )
       VALUES ($1, 'lecturer', $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`,
      [
        user.id,
        universityName,
        studyProgram,
        lecturerIdentityType,
        lecturerIdentityNumber,
        nip,
        uploadedFile.filename,
        uploadedFile.mimetype,
        uploadedFile.size,
      ]
    );

    const emailVerif = await issueEmailVerification(user, client);
    const phoneOtp = await issuePhoneOtp(user, client);

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Pendaftaran Mentor Dosen berhasil diterima. Silakan verifikasi email, verifikasi OTP telepon, dan tunggu persetujuan pengelola RPLearn.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          full_name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          mentor_type: 'lecturer',
          university_name: universityName,
          study_program: studyProgram,
          lecturer_identity_type: lecturerIdentityType,
          account_status: user.account_status,
          approval_status: 'pending',
          email_verified: false,
          phone_verified: false,
          created_at: user.created_at,
        },
        verification_required: true,
        approval_required: true,
        email_verification_expires_at: emailVerif.expiresAt,
        phone_otp_expires_at: phoneOtp.expiresAt,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    safeUnlinkFile(uploadedFile?.path);

    if (err.code === '23505') {
      const mapped = mapUniqueConstraintError(err);
      return res.status(409).json({
        success: false,
        status: 'error',
        message: mapped.message,
        errors: { [mapped.field]: [mapped.message] },
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Registrasi Pelajar kategori Siswa SMA/SMK (Wajib Undangan Mentor)
 * POST /api/auth/register/student/school
 */
export async function registerStudentSchool(req, res, next) {
  // Cegah manipulasi mentor_id atau privilege escalation melalui request body
  if (req.body.mentor_id !== undefined || (req.body.role !== undefined && req.body.role !== 'student')) {
    return res.status(403).json({
      success: false,
      status: 'error',
      message: 'Manipulasi mentor_id atau role melalui request tidak diperbolehkan.',
    });
  }

  const validation = validateStudentSchoolPayload(req.body);
  if (!validation.isValid) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Validasi pendaftaran Pelajar Siswa gagal.',
      errors: validation.errors,
    });
  }

  const { fullName, email, phone, password, educationLevel, schoolName, nis, nisn, invitationCode } =
    validation.data;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Kunci baris undangan secara atomik (anti race condition)
    const invitation = await lockInvitationForRegistration(client, invitationCode, email);

    // 2. Hash password dan buat akun Pelajar
    const passwordHash = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, role, account_status, terms_accepted_at)
       VALUES ($1, $2, $3, $4, 'student', 'pending_verification', NOW())
       RETURNING id, name, email, phone, role, account_status, created_at`,
      [fullName, email, phone, passwordHash]
    );

    const user = userRes.rows[0];

    // 3. Hubungkan otomatis ke Mentor pemilik undangan
    await client.query(
      `INSERT INTO student_profiles (
         user_id, student_type, mentor_id, education_level, school_name, nis, nisn
       )
       VALUES ($1, 'school', $2, $3, $4, $5, $6)`,
      [user.id, invitation.mentor_id, educationLevel, schoolName, nis, nisn]
    );

    // 4. Tandai undangan telah digunakan secara atomik
    await markInvitationUsed(client, invitation.id, user.id);

    // 4b. Buat notifikasi ke Mentor & sambutan ke Pelajar secara atomik
    await notifyStudentJoinedInvitation(
      { mentorId: invitation.mentor_id, studentId: user.id, studentName: user.name, invitationId: invitation.id },
      client
    );

    // 5. Kirim email verifikasi
    const emailVerif = await issueEmailVerification(user, client);

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Registrasi Pelajar Siswa berhasil. Silakan verifikasi email Anda untuk mengaktifkan akun.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          full_name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          student_type: 'school',
          mentor_id: invitation.mentor_id,
          education_level: educationLevel,
          school_name: schoolName,
          account_status: user.account_status,
          email_verified: false,
          created_at: user.created_at,
        },
        verification_required: true,
        email_verification_expires_at: emailVerif.expiresAt,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }

    if (err.code === '23505') {
      const mapped = mapUniqueConstraintError(err);
      return res.status(409).json({
        success: false,
        status: 'error',
        message: mapped.message,
        errors: { [mapped.field]: [mapped.message] },
      });
    }
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
        errors: err.field ? { [err.field]: [err.message] } : undefined,
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Registrasi Pelajar kategori Mahasiswa Perguruan Tinggi (Wajib Undangan Mentor)
 * POST /api/auth/register/student/university
 */
export async function registerStudentUniversity(req, res, next) {
  if (req.body.mentor_id !== undefined || (req.body.role !== undefined && req.body.role !== 'student')) {
    return res.status(403).json({
      success: false,
      status: 'error',
      message: 'Manipulasi mentor_id atau role melalui request tidak diperbolehkan.',
    });
  }

  const validation = validateStudentUniversityPayload(req.body);
  if (!validation.isValid) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Validasi pendaftaran Pelajar Mahasiswa gagal.',
      errors: validation.errors,
    });
  }

  const {
    fullName,
    email,
    phone,
    password,
    universityName,
    studyProgram,
    studentIdentityNumber,
    invitationCode,
  } = validation.data;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const invitation = await lockInvitationForRegistration(client, invitationCode, email);
    const passwordHash = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, role, account_status, terms_accepted_at)
       VALUES ($1, $2, $3, $4, 'student', 'pending_verification', NOW())
       RETURNING id, name, email, phone, role, account_status, created_at`,
      [fullName, email, phone, passwordHash]
    );

    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO student_profiles (
         user_id, student_type, mentor_id, university_name, study_program, student_identity_number
       )
       VALUES ($1, 'university', $2, $3, $4, $5)`,
      [user.id, invitation.mentor_id, universityName, studyProgram, studentIdentityNumber]
    );

    await markInvitationUsed(client, invitation.id, user.id);
    await notifyStudentJoinedInvitation(
      { mentorId: invitation.mentor_id, studentId: user.id, studentName: user.name, invitationId: invitation.id },
      client
    );
    const emailVerif = await issueEmailVerification(user, client);

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      status: 'success',
      message: 'Registrasi Pelajar Mahasiswa berhasil. Silakan verifikasi email Anda untuk mengaktifkan akun.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          full_name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          student_type: 'university',
          mentor_id: invitation.mentor_id,
          university_name: universityName,
          study_program: studyProgram,
          nim: studentIdentityNumber,
          account_status: user.account_status,
          email_verified: false,
          created_at: user.created_at,
        },
        verification_required: true,
        email_verification_expires_at: emailVerif.expiresAt,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }

    if (err.code === '23505') {
      const mapped = mapUniqueConstraintError(err);
      return res.status(409).json({
        success: false,
        status: 'error',
        message: mapped.message,
        errors: { [mapped.field]: [mapped.message] },
      });
    }
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
        errors: err.field ? { [err.field]: [err.message] } : undefined,
      });
    }
    next(err);
  } finally {
    client.release();
  }
}

/**
 * Login akun dengan penegakan status verifikasi & persetujuan role
 * POST /api/auth/login
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Email dan kata sandi wajib diisi.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const userResult = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.password_hash, u.role, u.avatar_url,
              u.study_start_date, u.study_end_date, u.email_verified_at, u.phone_verified_at,
              u.account_status, u.created_at,
              mp.mentor_type, mp.approval_status, mp.rejection_reason,
              sp.student_type, sp.mentor_id
       FROM users u
       LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.email = $1`,
      [normalizedEmail]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Email atau kata sandi tidak sesuai.',
      });
    }

    const user = userResult.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        status: 'error',
        message: 'Email atau kata sandi tidak sesuai.',
      });
    }

    // Validasi syarat aktivasi akun sebelum menerbitkan JWT full-access
    if (user.role === 'mentor') {
      if (!user.email_verified_at) {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Email Mentor belum diverifikasi. Silakan verifikasi email terlebih dahulu.',
          data: { account_status: user.account_status, email_verified: false, phone_verified: Boolean(user.phone_verified_at) },
        });
      }
      if (!user.phone_verified_at) {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Nomor telepon Mentor belum diverifikasi melalui OTP.',
          data: { account_status: user.account_status, email_verified: true, phone_verified: false },
        });
      }
      if (user.approval_status === 'rejected' || user.account_status === 'rejected') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Pendaftaran akun Mentor Anda ditolak oleh pengelola RPLearn.',
          data: { account_status: 'rejected', approval_status: 'rejected', rejection_reason: user.rejection_reason },
        });
      }
      if (user.approval_status !== 'approved' || user.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Akun Mentor masih menunggu persetujuan pengelola RPLearn.',
          data: { account_status: user.account_status, approval_status: user.approval_status || 'pending' },
        });
      }
    } else if (user.role === 'student') {
      if (!user.email_verified_at || user.account_status !== 'active') {
        return res.status(403).json({
          success: false,
          status: 'error',
          message: 'Email akun Pelajar belum diverifikasi. Silakan verifikasi email terlebih dahulu.',
          data: { account_status: user.account_status, email_verified: false },
        });
      }
    } else if (user.account_status && user.account_status !== 'active') {
      return res.status(403).json({
        success: false,
        status: 'error',
        message: 'Akun Anda tidak aktif atau ditangguhkan.',
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    delete user.password_hash;

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Login berhasil.',
      data: {
        user,
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Verifikasi Email
 * POST /api/auth/verify-email
 */
export async function verifyEmail(req, res, next) {
  try {
    const token = req.body.token || req.query.token;
    const result = await verifyEmailByToken(token);

    res.status(200).json({
      success: true,
      status: 'success',
      message:
        result.role === 'mentor'
          ? 'Email berhasil diverifikasi. Lanjutkan verifikasi OTP nomor telepon dan tunggu persetujuan pengelola.'
          : 'Email berhasil diverifikasi. Akun Pelajar Anda kini aktif dan siap digunakan.',
      data: {
        email: result.email,
        role: result.role,
        email_verified: true,
        account_status: result.accountStatus,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * Kirim ulang email verifikasi (dilindungi rate limiting)
 * POST /api/auth/resend-verification
 */
export async function resendVerification(req, res, next) {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Alamat email wajib diisi.',
      });
    }

    const userRes = await query(
      'SELECT id, name, email, email_verified_at FROM users WHERE email = $1',
      [email]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Akun dengan email tersebut tidak ditemukan.',
      });
    }

    const user = userRes.rows[0];
    if (user.email_verified_at) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Email akun ini sudah terverifikasi.',
      });
    }

    const issued = await issueEmailVerification(user);

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Tautan verifikasi email baru telah dikirim.',
      data: {
        email: user.email,
        expires_at: issued.expiresAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Verifikasi OTP Nomor Telepon
 * POST /api/auth/verify-phone
 */
export async function verifyPhone(req, res, next) {
  try {
    const { email, otp } = req.body;
    const result = await verifyPhoneOtpCode({
      email,
      userId: req.user?.id || null,
      otp,
    });

    res.status(200).json({
      success: true,
      status: 'success',
      message:
        result.role === 'mentor'
          ? 'Nomor telepon berhasil diverifikasi melalui OTP.'
          : 'Nomor telepon berhasil diverifikasi.',
      data: {
        phone: result.phone,
        role: result.role,
        phone_verified: true,
        account_status: result.accountStatus,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * Kirim ulang OTP Nomor Telepon (dilindungi rate limiting)
 * POST /api/auth/resend-otp
 */
export async function resendOtp(req, res, next) {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Alamat email akun wajib diisi.',
      });
    }

    const userRes = await query(
      'SELECT id, name, email, phone, phone_verified_at FROM users WHERE email = $1',
      [email]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Akun tidak ditemukan.',
      });
    }

    const user = userRes.rows[0];
    if (user.phone_verified_at) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nomor telepon akun ini sudah terverifikasi.',
      });
    }

    const issued = await issuePhoneOtp(user);

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Kode OTP baru telah dikirim ke nomor telepon terdaftar.',
      data: {
        phone: user.phone,
        expires_at: issued.expiresAt,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
}

/**
 * Ubah Password (Wajib Login)
 * POST /api/auth/change-password
 */
export async function changePassword(req, res, next) {
  try {
    const userId = req.user.id;
    const { current_password, new_password, confirm_password } = req.body;

    if (!current_password || !new_password || !confirm_password) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Password saat ini, password baru, dan konfirmasi password wajib diisi.',
      });
    }

    if (typeof new_password !== 'string' || new_password.length < 8) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Password baru minimal 8 karakter.',
      });
    }

    if (new_password !== confirm_password) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Konfirmasi password baru tidak cocok.',
      });
    }

    const userRes = await query('SELECT id, password_hash FROM users WHERE id = $1', [userId]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Akun pengguna tidak ditemukan.',
      });
    }

    const validCurrent = await bcrypt.compare(current_password, userRes.rows[0].password_hash);
    if (!validCurrent) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Password saat ini tidak sesuai.',
      });
    }

    const nextHash = await bcrypt.hash(new_password, 10);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      nextHash,
      userId,
    ]);

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Password berhasil diperbarui.',
    });
  } catch (err) {
    next(err);
  }
}

export async function getProfile(req, res, next) {
  try {
    const userId = req.user.id;
    const result = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.avatar_url,
              u.study_start_date, u.study_end_date, u.email_verified_at,
              u.phone_verified_at, u.account_status, u.created_at,
              mp.mentor_type, mp.education_level AS mentor_education_level,
              mp.school_name AS mentor_school_name, mp.university_name AS mentor_university_name,
              mp.study_program AS mentor_study_program, mp.approval_status,
              sp.student_type, sp.mentor_id, sp.education_level AS student_education_level,
              sp.school_name AS student_school_name, sp.university_name AS student_university_name,
              sp.study_program AS student_study_program, sp.student_identity_number
       FROM users u
       LEFT JOIN mentor_profiles mp ON mp.user_id = u.id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Data pengguna tidak ditemukan.',
      });
    }

    const user = result.rows[0];

    res.status(200).json({
      success: true,
      status: 'success',
      data: {
        ...user,
        user,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const userId = req.user.id;
    const { name, full_name, avatar_url, study_start_date, study_end_date } = req.body;
    const targetName = (full_name || name || '').trim();

    if (!targetName || targetName.length < 2) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Nama lengkap wajib diisi (minimal 2 karakter).',
      });
    }

    const result = await query(
      `UPDATE users 
       SET name = $1, 
           avatar_url = COALESCE($2, avatar_url),
           study_start_date = COALESCE($3, study_start_date),
           study_end_date = COALESCE($4, study_end_date),
           updated_at = NOW() 
       WHERE id = $5 
       RETURNING id, name, email, phone, role, avatar_url, study_start_date, study_end_date, updated_at`,
      [targetName, avatar_url || null, study_start_date || null, study_end_date || null, userId]
    );

    const updatedUser = result.rows[0];

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Profil berhasil diperbarui.',
      data: {
        ...updatedUser,
        user: updatedUser,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res) {
  res.status(200).json({
    success: true,
    status: 'success',
    message: 'Logout berhasil. Sesi pengguna telah diakhiri.',
  });
}

/**
 * Permintaan Reset Password ("Lupa password?" di Figma Login)
 * POST /api/auth/forgot-password
 * Anti-enumeration: selalu mengembalikan 200 dengan pesan generik agar email terdaftar tidak terbongkar
 */
export async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Format email tidak valid.',
      });
    }

    const userRes = await query('SELECT id, name, email FROM users WHERE email = $1', [email]);

    if (userRes.rows.length > 0) {
      const user = userRes.rows[0];
      // Invalidasi token reset lama yang belum terpakai
      await query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
        [user.id]
      );

      const rawToken = generateSecureToken(32);
      const tokenHash = sha256(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 menit

      await query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, tokenHash, expiresAt]
      );

      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token: rawToken,
        expiresAt,
      });
    }

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Jika email terdaftar, tautan reset password telah dikirim ke alamat email tersebut.',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Eksekusi Reset Password menggunakan token single-use
 * POST /api/auth/reset-password
 */
export async function resetPassword(req, res, next) {
  const { token, new_password, confirm_password } = req.body || {};

  if (!token || typeof token !== 'string' || token.trim().length < 16) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Token reset password tidak valid.',
    });
  }
  if (!new_password || typeof new_password !== 'string' || new_password.length < 8) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Password baru minimal 8 karakter.',
    });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({
      success: false,
      status: 'error',
      message: 'Konfirmasi password baru tidak cocok.',
    });
  }

  const tokenHash = sha256(token.trim());
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Token reset password tidak ditemukan atau tidak valid.',
      });
    }

    const record = tokenRes.rows[0];
    if (record.used_at) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Token reset password sudah pernah digunakan.',
      });
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Token reset password telah kedaluwarsa.',
      });
    }

    const nextHash = await bcrypt.hash(new_password, 10);
    await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      nextHash,
      record.user_id,
    ]);
    await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [record.id]);

    await client.query('COMMIT');

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Password berhasil direset. Silakan login menggunakan password baru Anda.',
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
 * Status konfigurasi Google OAuth (tanpa membocorkan client secret)
 * GET /api/auth/google/config
 */
export function getGoogleAuthConfig(req, res) {
  res.status(200).json({
    success: true,
    status: 'success',
    data: {
      configured: isGoogleOAuthConfigured(),
    },
  });
}

/**
 * Login / Account Linking dengan Google OAuth 2.0 / OpenID Connect
 * POST /api/auth/google
 * Body: { "id_token": "<Google ID Token>" }
 */
export async function loginWithGoogle(req, res, next) {
  try {
    const { id_token } = req.body || {};
    const result = await authenticateWithGoogleToken(id_token);

    res.status(200).json({
      success: true,
      status: 'success',
      message: result.account_linked
        ? 'Login dengan Google berhasil dan akun telah ditautkan.'
        : 'Login dengan Google berhasil.',
      data: result,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        status: 'error',
        message: err.message,
      });
    }
    next(err);
  }
}
