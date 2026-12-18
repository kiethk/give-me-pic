package com.givemepic.backend.studio.repository;

import com.givemepic.backend.studio.entity.Quiz;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QuizRepository extends JpaRepository<Quiz, UUID> {

    interface QuizOverviewRow {
        UUID getId();

        UUID getSubjectId();

        String getTitle();

        String getStatus();

        String getErrorMessage();

        long getQuestionCount();

        Integer getLastScore();

        Integer getLastTotal();

        Instant getUpdatedAt();
    }

    Optional<Quiz> findByIdAndUserId(UUID id, UUID userId);

    long countByUserIdAndStatus(UUID userId, String status);

    List<Quiz> findByStatusAndUpdatedAtBefore(String status, Instant cutoff);

    @Query(value = """
            WITH latest_attempts AS (
                SELECT DISTINCT ON (quiz_id)
                       quiz_id,
                       score,
                       total_questions
                FROM quiz_attempts
                WHERE user_id = :userId
                ORDER BY quiz_id, completed_at DESC
            )
            SELECT q.id AS "id",
                   q.subject_id AS "subjectId",
                   q.title AS "title",
                   q.status AS "status",
                   q.error_message AS "errorMessage",
                   COUNT(qq.id) AS "questionCount",
                   la.score AS "lastScore",
                   la.total_questions AS "lastTotal",
                   q.updated_at AS "updatedAt"
            FROM quizzes q
            LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
            LEFT JOIN latest_attempts la ON la.quiz_id = q.id
            WHERE q.user_id = :userId
            GROUP BY q.id, la.score, la.total_questions
            ORDER BY q.updated_at DESC
            """, nativeQuery = true)
    List<QuizOverviewRow> findOverviewByUserId(@Param("userId") UUID userId);

    @Query(value = """
            WITH latest_attempts AS (
                SELECT DISTINCT ON (quiz_id)
                       quiz_id,
                       score,
                       total_questions
                FROM quiz_attempts
                WHERE user_id = :userId
                ORDER BY quiz_id, completed_at DESC
            )
            SELECT q.id AS "id",
                   q.subject_id AS "subjectId",
                   q.title AS "title",
                   q.status AS "status",
                   q.error_message AS "errorMessage",
                   COUNT(qq.id) AS "questionCount",
                   la.score AS "lastScore",
                   la.total_questions AS "lastTotal",
                   q.updated_at AS "updatedAt"
            FROM quizzes q
            LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id
            LEFT JOIN latest_attempts la ON la.quiz_id = q.id
            WHERE q.user_id = :userId
              AND q.subject_id = :subjectId
            GROUP BY q.id, la.score, la.total_questions
            ORDER BY q.updated_at DESC
            """, nativeQuery = true)
    List<QuizOverviewRow> findOverviewByUserIdAndSubjectId(
            @Param("userId") UUID userId,
            @Param("subjectId") UUID subjectId
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE quizzes
            SET status = 'failed',
                error_message = :errorMessage,
                updated_at = now()
            WHERE id = :id
              AND status = 'generating'
            """, nativeQuery = true)
    int markFailedIfGenerating(
            @Param("id") UUID id,
            @Param("errorMessage") String errorMessage
    );
}
