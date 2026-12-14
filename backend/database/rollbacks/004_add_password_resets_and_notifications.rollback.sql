-- =====================================================================
-- Rollback Script for Migration 004: Password Resets & Notifications
-- =====================================================================

DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS password_reset_tokens;
