CREATE TABLE IF NOT EXISTS study_guides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    content_markdown TEXT NOT NULL DEFAULT '',
    source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array'),
    citations_json JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(citations_json) = 'array'),
    quota_year_month VARCHAR(7) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_guides_user_updated
    ON study_guides(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_study_guides_subject_id
    ON study_guides(subject_id)
    WHERE subject_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_study_guides_generating
    ON study_guides(updated_at)
    WHERE status = 'generating';

CREATE TABLE IF NOT EXISTS flashcard_decks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array'),
    quota_year_month VARCHAR(7) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcard_decks_user_updated
    ON flashcard_decks(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_flashcard_decks_subject_id
    ON flashcard_decks(subject_id)
    WHERE subject_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_flashcard_decks_generating
    ON flashcard_decks(updated_at)
    WHERE status = 'generating';

CREATE TABLE IF NOT EXISTS flashcards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deck_id UUID NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_index INTEGER NOT NULL CHECK (card_index >= 0),
    front_markdown TEXT NOT NULL,
    back_markdown TEXT NOT NULL,
    source_media_id UUID REFERENCES media_files(id) ON DELETE SET NULL,
    source_block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL,
    source_page_number INTEGER CHECK (source_page_number IS NULL OR source_page_number >= 1),
    ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5 CHECK (ease_factor >= 1.3),
    interval_days INTEGER NOT NULL DEFAULT 0 CHECK (interval_days >= 0),
    repetitions INTEGER NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
    next_review_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_flashcards_deck_order UNIQUE (deck_id, card_index)
);

CREATE INDEX IF NOT EXISTS idx_flashcards_user_due
    ON flashcards(user_id, next_review_at);

CREATE INDEX IF NOT EXISTS idx_flashcards_deck_due
    ON flashcards(deck_id, next_review_at);

CREATE INDEX IF NOT EXISTS idx_flashcards_source_media_id
    ON flashcards(source_media_id)
    WHERE source_media_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_flashcards_source_block_id
    ON flashcards(source_block_id)
    WHERE source_block_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    source_media_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_media_ids) = 'array'),
    quota_year_month VARCHAR(7) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quizzes_user_updated
    ON quizzes(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_quizzes_subject_id
    ON quizzes(subject_id)
    WHERE subject_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quizzes_generating
    ON quizzes(updated_at)
    WHERE status = 'generating';

CREATE TABLE IF NOT EXISTS quiz_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_index INTEGER NOT NULL CHECK (question_index >= 0),
    question_markdown TEXT NOT NULL,
    options_json JSONB NOT NULL CHECK (jsonb_typeof(options_json) = 'array' AND jsonb_array_length(options_json) = 4),
    correct_option_index INTEGER NOT NULL CHECK (correct_option_index BETWEEN 0 AND 3),
    explanation_markdown TEXT NOT NULL,
    source_media_id UUID REFERENCES media_files(id) ON DELETE SET NULL,
    source_block_id UUID REFERENCES media_blocks(id) ON DELETE SET NULL,
    source_page_number INTEGER CHECK (source_page_number IS NULL OR source_page_number >= 1),
    CONSTRAINT uq_quiz_questions_order UNIQUE (quiz_id, question_index)
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz_id
    ON quiz_questions(quiz_id, question_index);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_source_media_id
    ON quiz_questions(source_media_id)
    WHERE source_media_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_quiz_questions_source_block_id
    ON quiz_questions(source_block_id)
    WHERE source_block_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answers_json JSONB NOT NULL CHECK (jsonb_typeof(answers_json) = 'array'),
    score INTEGER NOT NULL CHECK (score >= 0),
    total_questions INTEGER NOT NULL CHECK (total_questions >= 1 AND score <= total_questions),
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_user
    ON quiz_attempts(quiz_id, user_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_id
    ON quiz_attempts(user_id, completed_at DESC);

ALTER TABLE usage_monthly
    ADD COLUMN IF NOT EXISTS studio_generations_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_usage_monthly_studio_generations_count') THEN
        ALTER TABLE usage_monthly
            ADD CONSTRAINT chk_usage_monthly_studio_generations_count
                CHECK (studio_generations_count >= 0);
    END IF;
END $$;
