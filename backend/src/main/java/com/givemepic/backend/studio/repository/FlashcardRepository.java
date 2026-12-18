package com.givemepic.backend.studio.repository;

import com.givemepic.backend.studio.entity.Flashcard;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FlashcardRepository extends JpaRepository<Flashcard, UUID> {

    List<Flashcard> findByDeckIdOrderByCardIndexAsc(UUID deckId);

    long countByUserIdAndNextReviewAtLessThanEqual(UUID userId, Instant now);

    long countByDeckIdAndNextReviewAtLessThanEqual(UUID deckId, Instant now);

    List<Flashcard> findTop50ByUserIdAndNextReviewAtLessThanEqualOrderByNextReviewAtAsc(UUID userId, Instant now);

    @Query("""
            SELECT COUNT(f)
            FROM Flashcard f
            JOIN FlashcardDeck d ON f.deckId = d.id
            WHERE f.userId = :userId
              AND d.subjectId = :subjectId
              AND f.nextReviewAt <= :now
            """)
    long countDueByUserIdAndSubjectId(
            @Param("userId") UUID userId,
            @Param("subjectId") UUID subjectId,
            @Param("now") Instant now
    );

    @Query("""
            SELECT f
            FROM Flashcard f
            JOIN FlashcardDeck d ON f.deckId = d.id
            WHERE f.userId = :userId
              AND d.subjectId = :subjectId
              AND f.nextReviewAt <= :now
            ORDER BY f.nextReviewAt ASC
            LIMIT 50
            """)
    List<Flashcard> findTop50DueByUserIdAndSubjectId(
            @Param("userId") UUID userId,
            @Param("subjectId") UUID subjectId,
            @Param("now") Instant now
    );

    Optional<Flashcard> findByIdAndUserId(UUID id, UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT f FROM Flashcard f WHERE f.id = :id AND f.userId = :userId")
    Optional<Flashcard> findByIdAndUserIdForUpdate(
            @Param("id") UUID id,
            @Param("userId") UUID userId
    );
}
