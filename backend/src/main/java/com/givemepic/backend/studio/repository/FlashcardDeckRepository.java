package com.givemepic.backend.studio.repository;

import com.givemepic.backend.studio.dto.FlashcardDeckSummary;
import com.givemepic.backend.studio.entity.FlashcardDeck;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FlashcardDeckRepository extends JpaRepository<FlashcardDeck, UUID> {

    Optional<FlashcardDeck> findByIdAndUserId(UUID id, UUID userId);

    long countByUserIdAndStatus(UUID userId, String status);

    List<FlashcardDeck> findByStatusAndUpdatedAtBefore(String status, Instant cutoff);

    @Query("""
            SELECT new com.givemepic.backend.studio.dto.FlashcardDeckSummary(
                d.id,
                d.subjectId,
                d.title,
                d.status,
                d.errorMessage,
                COUNT(f.id),
                COALESCE(SUM(CASE WHEN f.id IS NOT NULL AND f.nextReviewAt <= :now THEN 1L ELSE 0L END), 0L),
                d.updatedAt
            )
            FROM FlashcardDeck d
            LEFT JOIN Flashcard f ON f.deckId = d.id
            WHERE d.userId = :userId
            GROUP BY d.id, d.subjectId, d.title, d.status, d.errorMessage, d.updatedAt
            ORDER BY d.updatedAt DESC
            """)
    List<FlashcardDeckSummary> findOverviewByUserId(
            @Param("userId") UUID userId,
            @Param("now") Instant now
    );

    @Query("""
            SELECT new com.givemepic.backend.studio.dto.FlashcardDeckSummary(
                d.id,
                d.subjectId,
                d.title,
                d.status,
                d.errorMessage,
                COUNT(f.id),
                COALESCE(SUM(CASE WHEN f.id IS NOT NULL AND f.nextReviewAt <= :now THEN 1L ELSE 0L END), 0L),
                d.updatedAt
            )
            FROM FlashcardDeck d
            LEFT JOIN Flashcard f ON f.deckId = d.id
            WHERE d.userId = :userId
              AND d.subjectId = :subjectId
            GROUP BY d.id, d.subjectId, d.title, d.status, d.errorMessage, d.updatedAt
            ORDER BY d.updatedAt DESC
            """)
    List<FlashcardDeckSummary> findOverviewByUserIdAndSubjectId(
            @Param("userId") UUID userId,
            @Param("subjectId") UUID subjectId,
            @Param("now") Instant now
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE flashcard_decks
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
