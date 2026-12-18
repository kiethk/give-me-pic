package com.givemepic.backend.studio.service;

import com.givemepic.backend.chat.dto.CitationResponse;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.studio.dto.FlashcardItemResponse;
import com.givemepic.backend.studio.entity.Flashcard;
import com.givemepic.backend.studio.repository.FlashcardRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FlashcardReviewServiceTests {

    @Mock
    private FlashcardRepository flashcardRepository;

    @Mock
    private MediaRepository mediaRepository;

    @Mock
    private MediaBlockRepository mediaBlockRepository;

    private FlashcardReviewService reviewService;

    private final UUID userId = UUID.randomUUID();
    private final UUID deckId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        StudioCitationHydrator citationHydrator = new StudioCitationHydrator(mediaRepository, mediaBlockRepository);
        reviewService = new FlashcardReviewService(flashcardRepository, citationHydrator);
    }

    @Test
    void againResetsProgressAndSchedulesInTenMinutesWithFloor13() {
        Flashcard card = newCard(2, 12, 1.35d);
        when(flashcardRepository.findByIdAndUserIdForUpdate(card.getId(), userId)).thenReturn(Optional.of(card));
        when(flashcardRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Instant before = Instant.now();
        FlashcardItemResponse response = reviewService.review(userId, card.getId(), "again");

        assertThat(response.repetitions()).isZero();
        assertThat(response.intervalDays()).isZero();
        assertThat(response.easeFactor()).isEqualTo(1.3d);
        assertThat(response.nextReviewAt()).isCloseTo(before.plus(10, ChronoUnit.MINUTES), within(5, ChronoUnit.SECONDS));
        assertThat(response.lastReviewedAt()).isNotNull();
    }

    @Test
    void goodFollowsCanonicalSm2IntervalsAndUpdatesEaseFactor() {
        Flashcard card = newCard(0, 0, 2.5d);
        when(flashcardRepository.findByIdAndUserIdForUpdate(card.getId(), userId)).thenReturn(Optional.of(card));
        when(flashcardRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        FlashcardItemResponse first = reviewService.review(userId, card.getId(), "good");
        assertThat(first.repetitions()).isEqualTo(1);
        assertThat(first.intervalDays()).isEqualTo(1);
        assertThat(first.easeFactor()).isCloseTo(2.5d, within(0.0001d));

        FlashcardItemResponse second = reviewService.review(userId, card.getId(), "good");
        assertThat(second.repetitions()).isEqualTo(2);
        assertThat(second.intervalDays()).isEqualTo(6);
        assertThat(second.easeFactor()).isCloseTo(2.5d, within(0.0001d));

        FlashcardItemResponse third = reviewService.review(userId, card.getId(), "good");
        assertThat(third.repetitions()).isEqualTo(3);
        assertThat(third.intervalDays()).isEqualTo(15);
    }

    @Test
    void easyAndHardAdjustIntervalsAndEaseFactorAndHydrateCitation() {
        UUID mediaId = UUID.randomUUID();
        UUID blockId = UUID.randomUUID();
        Flashcard easyCard = newCard(0, 0, 2.5d);
        easyCard.setSourceMediaId(mediaId);
        easyCard.setSourceBlockId(blockId);
        easyCard.setSourcePageNumber(2);

        when(flashcardRepository.findByIdAndUserIdForUpdate(easyCard.getId(), userId)).thenReturn(Optional.of(easyCard));
        when(flashcardRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(mediaRepository.findByIdInAndUserId(Set.of(mediaId), userId)).thenReturn(List.of(
                Media.builder().id(mediaId).userId(userId).fileName("slides.pdf").sourceType("pdf")
                        .storedName("s").sizeBytes(100L).storagePath("p").url("/u").build()
        ));
        when(mediaBlockRepository.findByIdIn(Set.of(blockId))).thenReturn(List.of(
                MediaBlock.builder().id(blockId).mediaId(mediaId).ocrResultId(UUID.randomUUID())
                        .pageNumber(2).blockIndex(0).blockType("text").contentMarkdown("note").ocrEngine("paddle")
                        .bboxJson(List.of(0.1, 0.2, 0.3, 0.4)).build()
        ));

        FlashcardItemResponse easyRes = reviewService.review(userId, easyCard.getId(), "easy");
        assertThat(easyRes.repetitions()).isEqualTo(1);
        assertThat(easyRes.intervalDays()).isEqualTo(4);
        assertThat(easyRes.easeFactor()).isCloseTo(2.6d, within(0.0001d));
        CitationResponse citation = easyRes.citation();
        assertThat(citation).isNotNull();
        assertThat(citation.imageUrl()).isEqualTo("/api/media/" + mediaId + "/image");
        assertThat(citation.bbox()).containsExactly(0.1, 0.2, 0.3, 0.4);

        Flashcard hardCard = newCard(2, 10, 2.5d);
        when(flashcardRepository.findByIdAndUserIdForUpdate(hardCard.getId(), userId)).thenReturn(Optional.of(hardCard));
        FlashcardItemResponse hardRes = reviewService.review(userId, hardCard.getId(), "hard");
        assertThat(hardRes.repetitions()).isEqualTo(3);
        assertThat(hardRes.intervalDays()).isEqualTo(20);
        assertThat(hardRes.easeFactor()).isCloseTo(2.36d, within(0.0001d));
    }

    @Test
    void rejectsInvalidRatingAndMissingCard() {
        UUID cardId = UUID.randomUUID();
        assertThatThrownBy(() -> reviewService.review(userId, cardId, "invalid"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));

        when(flashcardRepository.findByIdAndUserIdForUpdate(cardId, userId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> reviewService.review(userId, cardId, "good"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    private Flashcard newCard(int reps, int intervalDays, double easeFactor) {
        return Flashcard.builder()
                .id(UUID.randomUUID())
                .deckId(deckId)
                .userId(userId)
                .cardIndex(0)
                .frontMarkdown("Front")
                .backMarkdown("Back")
                .repetitions(reps)
                .intervalDays(intervalDays)
                .easeFactor(easeFactor)
                .nextReviewAt(Instant.now())
                .build();
    }
}
