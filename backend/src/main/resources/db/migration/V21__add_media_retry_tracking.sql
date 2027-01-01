ALTER TABLE media_files
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN ocr_retry_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN embedding_retry_count INTEGER NOT NULL DEFAULT 0;

UPDATE media_files SET updated_at = created_at;

CREATE INDEX idx_media_recovery_candidates
    ON media_files(updated_at)
    WHERE ocr_status IN ('pending', 'processing', 'failed')
       OR embedding_status IN ('pending', 'processing', 'failed');
