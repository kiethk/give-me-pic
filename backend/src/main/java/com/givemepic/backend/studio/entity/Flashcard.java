package com.givemepic.backend.studio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "flashcards",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_flashcards_deck_order",
                columnNames = {"deck_id", "card_index"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Flashcard {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "deck_id", nullable = false)
    private UUID deckId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "card_index", nullable = false)
    private Integer cardIndex;

    @Column(name = "front_markdown", nullable = false, columnDefinition = "TEXT")
    private String frontMarkdown;

    @Column(name = "back_markdown", nullable = false, columnDefinition = "TEXT")
    private String backMarkdown;

    @Column(name = "source_media_id")
    private UUID sourceMediaId;

    @Column(name = "source_block_id")
    private UUID sourceBlockId;

    @Column(name = "source_page_number")
    private Integer sourcePageNumber;

    @Column(name = "ease_factor", nullable = false)
    @Builder.Default
    private Double easeFactor = 2.5d;

    @Column(name = "interval_days", nullable = false)
    @Builder.Default
    private Integer intervalDays = 0;

    @Column(nullable = false)
    @Builder.Default
    private Integer repetitions = 0;

    @Column(name = "next_review_at", nullable = false)
    private Instant nextReviewAt;

    @Column(name = "last_reviewed_at")
    private Instant lastReviewedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (nextReviewAt == null) {
            nextReviewAt = now;
        }
        if (easeFactor == null) {
            easeFactor = 2.5d;
        }
        if (intervalDays == null) {
            intervalDays = 0;
        }
        if (repetitions == null) {
            repetitions = 0;
        }
    }
}
