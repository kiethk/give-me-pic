-- Add GIN full-text search expression index on document_chunks for Hybrid Search (Vector + FTS + RRF).
-- Zero schema column changes; preserves Hibernate ddl-auto: validate.
CREATE INDEX IF NOT EXISTS idx_document_chunks_fts
    ON document_chunks
    USING GIN (to_tsvector('simple', coalesce(content, '')));
