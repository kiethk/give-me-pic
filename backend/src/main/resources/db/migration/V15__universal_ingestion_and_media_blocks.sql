ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) NOT NULL DEFAULT 'image',
    ADD COLUMN IF NOT EXISTS total_page_count INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS processed_page_count INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS truncated BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS ocr_warning TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_media_files_source_type') THEN
        ALTER TABLE media_files
            ADD CONSTRAINT chk_media_files_source_type
                CHECK (source_type IN ('image', 'pdf', 'docx', 'pptx'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_media_files_total_page_count') THEN
        ALTER TABLE media_files
            ADD CONSTRAINT chk_media_files_total_page_count
                CHECK (total_page_count >= 1);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_media_files_processed_page_count') THEN
        ALTER TABLE media_files
            ADD CONSTRAINT chk_media_files_processed_page_count
                CHECK (processed_page_count >= 0 AND processed_page_count <= total_page_count);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS media_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    media_id UUID NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
    ocr_result_id UUID NOT NULL REFERENCES ocr_results(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL DEFAULT 1 CHECK (page_number >= 1),
    block_index INTEGER NOT NULL CHECK (block_index >= 0),
    block_type VARCHAR(30) NOT NULL CHECK (block_type IN ('title', 'text', 'table', 'equation', 'figure', 'caption')),
    bbox_json JSONB CHECK (bbox_json IS NULL OR (jsonb_typeof(bbox_json) = 'array' AND jsonb_array_length(bbox_json) = 4)),
    cropped_storage_path TEXT,
    content_markdown TEXT NOT NULL,
    ocr_engine VARCHAR(30) NOT NULL,
    confidence_score REAL CHECK (confidence_score IS NULL OR (confidence_score >= 0.0 AND confidence_score <= 1.0)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_media_blocks_order UNIQUE (media_id, page_number, block_index)
);

CREATE INDEX IF NOT EXISTS idx_media_blocks_media_page
    ON media_blocks(media_id, page_number, block_index);

CREATE INDEX IF NOT EXISTS idx_media_blocks_ocr_result_id
    ON media_blocks(ocr_result_id);

CREATE INDEX IF NOT EXISTS idx_media_blocks_figures
    ON media_blocks(media_id)
    WHERE block_type = 'figure';

ALTER TABLE document_chunks
    ADD COLUMN IF NOT EXISTS block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS page_number INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_document_chunks_page_number') THEN
        ALTER TABLE document_chunks
            ADD CONSTRAINT chk_document_chunks_page_number
                CHECK (page_number IS NULL OR page_number >= 1);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_document_chunks_block_id
    ON document_chunks(block_id)
    WHERE block_id IS NOT NULL;

ALTER TABLE usage_monthly
    ADD COLUMN IF NOT EXISTS documents_uploaded_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_usage_monthly_documents_uploaded_count') THEN
        ALTER TABLE usage_monthly
            ADD CONSTRAINT chk_usage_monthly_documents_uploaded_count
                CHECK (documents_uploaded_count >= 0);
    END IF;
END $$;
