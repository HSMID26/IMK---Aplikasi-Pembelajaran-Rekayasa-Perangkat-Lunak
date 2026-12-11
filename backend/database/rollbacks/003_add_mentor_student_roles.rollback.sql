-- =====================================================================
-- Rollback Script for Migration 003: Mentor & Pelajar Roles
-- Jalankan secara manual hanya jika ingin membatalkan Migration 003
-- =====================================================================

DROP TABLE IF EXISTS mentor_approval_logs;
DROP TABLE IF EXISTS phone_otp_codes;
DROP TABLE IF EXISTS email_verification_tokens;
DROP TABLE IF EXISTS mentor_invitations;
DROP TABLE IF EXISTS student_profiles;
DROP TABLE IF EXISTS mentor_profiles;

ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_users_account_status;
DROP INDEX IF EXISTS idx_users_role;
DROP INDEX IF EXISTS idx_users_account_status;
DROP INDEX IF EXISTS idx_users_phone;

ALTER TABLE users DROP COLUMN IF EXISTS terms_accepted_at;
ALTER TABLE users DROP COLUMN IF EXISTS account_status;
ALTER TABLE users DROP COLUMN IF EXISTS phone_verified_at;
ALTER TABLE users DROP COLUMN IF EXISTS email_verified_at;
ALTER TABLE users DROP COLUMN IF EXISTS phone;
