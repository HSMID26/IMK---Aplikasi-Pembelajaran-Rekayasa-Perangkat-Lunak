-- =====================================================================
-- RPLearn Database Migration 003: Mentor & Pelajar Roles, Verification,
-- Invitations, and Mentor Approval System
-- Safe, additive, idempotent migration (non-destructive)
-- =====================================================================

-- 1. Perluas tabel users secara aman (additive columns)
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(25) DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status VARCHAR(30) DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

-- Pastikan constraint account_status terpasang dengan aman
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_account_status'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT chk_users_account_status
      CHECK (account_status IN ('pending_verification', 'pending_approval', 'active', 'rejected', 'suspended'));
  END IF;
END $$;

-- Grandfather existing active accounts agar tidak merusak data existing
UPDATE users
SET email_verified_at = COALESCE(email_verified_at, created_at),
    account_status = COALESCE(account_status, 'active')
WHERE account_status = 'active' AND email_verified_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_account_status ON users(account_status);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

-- 2. Tabel Profil Mentor (Guru SMA/SMK & Dosen Perguruan Tinggi)
CREATE TABLE IF NOT EXISTS mentor_profiles (
    id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mentor_type VARCHAR(20) NOT NULL CHECK (mentor_type IN ('teacher', 'lecturer')),
    education_level VARCHAR(10) CHECK (education_level IN ('SMA', 'SMK')),
    school_name VARCHAR(200),
    nuptk VARCHAR(30),
    university_name VARCHAR(200),
    study_program VARCHAR(150),
    lecturer_identity_type VARCHAR(10) CHECK (lecturer_identity_type IN ('NIDN', 'NIDK')),
    lecturer_identity_number VARCHAR(30),
    nip VARCHAR(30),
    identity_document_path VARCHAR(255) NOT NULL,
    identity_document_mime VARCHAR(100) NOT NULL,
    identity_document_size INT NOT NULL,
    approval_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    approved_at TIMESTAMP WITH TIME ZONE,
    approved_by INT REFERENCES users(id) ON DELETE SET NULL,
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Partial unique indexes untuk nomor identitas profesi (unik jika diisi)
CREATE UNIQUE INDEX IF NOT EXISTS uq_mentor_nuptk
  ON mentor_profiles(nuptk) WHERE nuptk IS NOT NULL AND nuptk <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_mentor_lecturer_identity
  ON mentor_profiles(lecturer_identity_type, lecturer_identity_number)
  WHERE lecturer_identity_number IS NOT NULL AND lecturer_identity_number <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_mentor_lecturer_identity_num
  ON mentor_profiles(lecturer_identity_number)
  WHERE lecturer_identity_number IS NOT NULL AND lecturer_identity_number <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_mentor_nip
  ON mentor_profiles(nip) WHERE nip IS NOT NULL AND nip <> '';

CREATE INDEX IF NOT EXISTS idx_mentor_profiles_status ON mentor_profiles(approval_status);
CREATE INDEX IF NOT EXISTS idx_mentor_profiles_type ON mentor_profiles(mentor_type);

-- 3. Tabel Profil Pelajar (Siswa SMA/SMK & Mahasiswa)
CREATE TABLE IF NOT EXISTS student_profiles (
    id SERIAL PRIMARY KEY,
    user_id INT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_type VARCHAR(20) NOT NULL CHECK (student_type IN ('school', 'university')),
    mentor_id INT REFERENCES users(id) ON DELETE SET NULL,
    education_level VARCHAR(10) CHECK (education_level IN ('SMA', 'SMK')),
    school_name VARCHAR(200),
    nis VARCHAR(30),
    nisn VARCHAR(30),
    university_name VARCHAR(200),
    study_program VARCHAR(150),
    student_identity_number VARCHAR(40),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_nisn
  ON student_profiles(nisn) WHERE nisn IS NOT NULL AND nisn <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_nim_nrp
  ON student_profiles(student_identity_number)
  WHERE student_identity_number IS NOT NULL AND student_identity_number <> '';

CREATE INDEX IF NOT EXISTS idx_student_profiles_mentor ON student_profiles(mentor_id);
CREATE INDEX IF NOT EXISTS idx_student_profiles_type ON student_profiles(student_type);

-- 4. Tabel Undangan Mentor ke Pelajar (Single-use, Expiring, Atomic)
CREATE TABLE IF NOT EXISTS mentor_invitations (
    id SERIAL PRIMARY KEY,
    mentor_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code VARCHAR(32) UNIQUE NOT NULL,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    student_email VARCHAR(150),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used', 'expired', 'revoked')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_by_user_id INT REFERENCES users(id) ON DELETE SET NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mentor_invitations_mentor ON mentor_invitations(mentor_id);
CREATE INDEX IF NOT EXISTS idx_mentor_invitations_code ON mentor_invitations(code);
CREATE INDEX IF NOT EXISTS idx_mentor_invitations_status ON mentor_invitations(status);

-- 5. Tabel Token Verifikasi Email (Disimpan sebagai SHA-256 hash)
CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_verif_user ON email_verification_tokens(user_id);

-- 6. Tabel Kode OTP Verifikasi Nomor Telepon (Disimpan sebagai SHA-256 hash)
CREATE TABLE IF NOT EXISTS phone_otp_codes (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone VARCHAR(25) NOT NULL,
    otp_hash VARCHAR(64) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_phone_otp_user ON phone_otp_codes(user_id);

-- 7. Tabel Log Audit Persetujuan Mentor oleh Pengelola RPLearn
CREATE TABLE IF NOT EXISTS mentor_approval_logs (
    id SERIAL PRIMARY KEY,
    mentor_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reviewer_user_id INT REFERENCES users(id) ON DELETE SET NULL,
    decision VARCHAR(20) NOT NULL CHECK (decision IN ('approved', 'rejected')),
    reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mentor_approval_logs_mentor ON mentor_approval_logs(mentor_user_id);
