-- =====================================================================
-- RPLearn Database Migration 005:
-- 1. Notification deduplication key (event_key)
-- 2. Google OAuth 2.0 / OIDC identity columns (google_sub, auth_provider)
-- 3. Actual Learning Session Time Tracking (learning_sessions)
-- Safe, additive, idempotent migration (non-destructive)
-- =====================================================================

-- 1. Kolom deduplikasi event pada notifications
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_key VARCHAR(120) DEFAULT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_user_event_key
  ON notifications(user_id, event_key)
  WHERE event_key IS NOT NULL;

-- 2. Kolom identitas Google OAuth 2.0 / OIDC pada users
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(128) DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) NOT NULL DEFAULT 'local';

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_google_sub
  ON users(google_sub)
  WHERE google_sub IS NOT NULL AND google_sub <> '';

-- 3. Tabel pencatatan waktu belajar aktual pada materi/submateri
CREATE TABLE IF NOT EXISTS learning_sessions (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submaterial_id INT NOT NULL REFERENCES submaterials(id) ON DELETE CASCADE,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP WITH TIME ZONE,
    duration_seconds INT NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0 AND duration_seconds <= 7200),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Cegah lebih dari 1 sesi aktif bersamaan untuk pengguna yang sama (anti overlap)
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_learning_session_user
  ON learning_sessions(user_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_learning_sessions_user ON learning_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_learning_sessions_submaterial ON learning_sessions(submaterial_id);
CREATE INDEX IF NOT EXISTS idx_learning_sessions_status ON learning_sessions(user_id, status);
