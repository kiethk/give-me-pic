ALTER TABLE media_files
    ALTER COLUMN subject_id DROP NOT NULL;

ALTER TABLE media_files
    ADD COLUMN classification_status VARCHAR(20) NOT NULL DEFAULT 'manual';

CREATE INDEX idx_media_user_unassigned
    ON media_files(user_id, created_at DESC)
    WHERE subject_id IS NULL;
