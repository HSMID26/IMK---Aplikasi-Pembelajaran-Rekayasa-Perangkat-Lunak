-- ========================================================
-- RPLearn Database Migration 002: Learning Progress & Profile
-- Mendukung pelacakan progres belajar dan personalisasi mahasiswa
-- ========================================================

-- 1. Tabel Pelacakan Progres Belajar Mahasiswa per Submateri
CREATE TABLE IF NOT EXISTS user_learning_progress (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submaterial_id INT NOT NULL REFERENCES submaterials(id) ON DELETE CASCADE,
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_submaterial UNIQUE (user_id, submaterial_id)
);

CREATE INDEX IF NOT EXISTS idx_user_learning_progress_user ON user_learning_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_user_learning_progress_submaterial ON user_learning_progress(submaterial_id);

-- 2. Tambah kolom avatar dan phone pada tabel users jika belum ada (opsional untuk profil)
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(255) DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS study_start_date DATE DEFAULT '2025-01-01';
ALTER TABLE users ADD COLUMN IF NOT EXISTS study_end_date DATE DEFAULT '2025-12-31';
