-- Deduplicate any legacy rows with identical token_hash, keeping the newest (created_at, id)
WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY token_hash ORDER BY created_at DESC, id DESC) AS rn
    FROM refresh_tokens
)
DELETE FROM refresh_tokens
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_refresh_tokens_token_hash
    ON refresh_tokens(token_hash);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active
    ON refresh_tokens(user_id)
    WHERE revoked = false;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
    ON refresh_tokens(expires_at);
