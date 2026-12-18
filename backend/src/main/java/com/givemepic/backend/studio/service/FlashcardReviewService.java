package com.givemepic.backend.studio.service;

import com.givemepic.backend.chat.dto.CitationResponse;
import com.givemepic.backend.studio.dto.FlashcardItemResponse;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.repository.FlashcardRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class FlashcardReviewService {

    private static final double MIN_EASE_FACTOR = 1.3d;

    private final FlashcardRepository flashcardRepository;
    private final StudioCitationHydrator citationHydrator;

    @Transactional
    public FlashcardItemResponse review(UUID userId, UUID cardId, String rating) {
        int quality = parseQuality(rating);
        Flashcard card = flashcardRepository.findByIdAndUserIdForUpdate(cardId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Flashcard not found"));

        Instant now = Instant.now();
        applySm2(card, quality, now);
        Flashcard saved = flashcardRepository.save(card);

        StudioCitationHydrator.CitationContext ctx = citationHydrator.loadContext(
                userId,
                saved.getSourceMediaId() != null ? List.of(saved.getSourceMediaId()) : List.of(),
                saved.getSourceBlockId() != null ? List.of(saved.getSourceBlockId()) : List.of()
        );
        CitationResponse citation = ctx.toCitationResponse(
                saved.getSourceMediaId(),
                saved.getSourceBlockId(),
                saved.getSourcePageNumber()
        );

        return toResponse(saved, citation);
    }

    static FlashcardItemResponse toResponse(Flashcard card, CitationResponse citation) {
        return new FlashcardItemResponse(
                card.getId(),
                card.getDeckId(),
                card.getCardIndex(),
                card.getFrontMarkdown(),
                card.getBackMarkdown(),
                card.getEaseFactor(),
                card.getIntervalDays(),
                card.getRepetitions(),
                card.getNextReviewAt(),
                card.getLastReviewedAt(),
                citation
        );
    }

    static void applySm2(Flashcard card, int q, Instant now) {
        double ef = card.getEaseFactor() != null ? card.getEaseFactor() : 2.5d;
        int rep = card.getRepetitions() != null ? card.getRepetitions() : 0;
        int interval = card.getIntervalDays() != null ? card.getIntervalDays() : 0;

        if (q < 3) {
            rep = 0;
            interval = 0;
            ef = Math.max(MIN_EASE_FACTOR, ef - 0.2d);
            card.setNextReviewAt(now.plus(10, ChronoUnit.MINUTES));
        } else {
            if (rep == 0) {
                interval = (q == 5) ? 4 : 1;
            } else if (rep == 1) {
                interval = 6;
            } else {
                double modifier = switch (q) {
                    case 3 -> 0.8d;
                    case 5 -> 1.3d;
                    default -> 1.0d;
                };
                interval = Math.max(1, (int) Math.round(interval * ef * modifier));
            }
            rep = rep + 1;
            ef = Math.max(MIN_EASE_FACTOR, ef + (0.1d - (5 - q) * (0.08d + (5 - q) * 0.02d)));
            card.setNextReviewAt(now.plus(interval, ChronoUnit.DAYS));
        }

        card.setRepetitions(rep);
        card.setIntervalDays(interval);
        card.setEaseFactor(ef);
        card.setLastReviewedAt(now);
    }

    private static int parseQuality(String rating) {
        if (rating == null || rating.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "rating must be one of: again, hard, good, easy");
        }
        return switch (rating.trim().toLowerCase(Locale.ROOT)) {
            case "again" -> 1;
            case "hard" -> 3;
            case "good" -> 4;
            case "easy" -> 5;
            default -> throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "rating must be one of: again, hard, good, easy"
            );
        };
    }
}
