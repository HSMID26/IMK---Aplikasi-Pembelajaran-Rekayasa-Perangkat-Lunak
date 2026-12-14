-- =====================================================================
-- Rollback Script for Migration 005
-- =====================================================================

DROP TABLE IF EXISTS learning_sessions;

DROP INDEX IF EXISTS uq_users_google_sub;
ALTER TABLE users DROP COLUMN IF EXISTS auth_provider;
ALTER TABLE users DROP COLUMN IF EXISTS google_sub;

DROP INDEX IF EXISTS uq_notifications_user_event_key;
ALTER TABLE notifications DROP COLUMN IF EXISTS event_key;
