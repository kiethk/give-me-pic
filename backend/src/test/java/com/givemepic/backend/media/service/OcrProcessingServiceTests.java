package com.givemepic.backend.media.service;

import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.OcrResult;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.repository.OcrResultRepository;
import com.givemepic.backend.media.storage.ObjectStorageService;
import com.givemepic.backend.subject.service.SubjectSuggestionService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OcrProcessingServiceTests {

    @Mock
    private MediaRepository mediaRepository;

    @Mock
    private OcrResultRepository ocrResultRepository;

    @Mock
    private ObjectStorageService objectStorageService;

    @Mock
    private OcrEngine ocrEngine;

    @Mock
    private SubjectSuggestionService subjectSuggestionService;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private OcrTransactionService ocrTransactionService;

    @Test
    void processStoresOcrTextAndMarksMediaCompleted() {
        UUID mediaId = UUID.randomUUID();
        Media media = media(mediaId);
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));
        when(objectStorageService.download("user/subject/object.jpg")).thenReturn(new byte[] {1, 2});
        when(ocrEngine.extractText(any(), eq("image/jpeg"), eq("notes.jpg"))).thenReturn("Newton's laws");
        when(ocrEngine.name()).thenReturn("test-engine");
        when(ocrResultRepository.findByMediaId(mediaId)).thenReturn(Optional.empty());
        when(ocrResultRepository.save(any(OcrResult.class))).thenAnswer(invocation -> {
            OcrResult result = invocation.getArgument(0);
            result.setId(UUID.randomUUID());
            return result;
        });

        ocrTransactionService.process(mediaId);

        assertEquals("completed", media.getOcrStatus());
        verify(ocrResultRepository).save(any(OcrResult.class));
        verify(ocrEngine).extractText(any(), eq("image/jpeg"), eq("notes.jpg"));
    }

    @Test
    void processStoresFailureAndMarksMediaFailed() {
        UUID mediaId = UUID.randomUUID();
        Media media = media(mediaId);
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));
        when(objectStorageService.download("user/subject/object.jpg")).thenThrow(new IllegalStateException("MinIO unavailable"));
        when(ocrEngine.name()).thenReturn("test-engine");
        when(ocrResultRepository.findByMediaId(mediaId)).thenReturn(Optional.empty());

        ocrTransactionService.process(mediaId);

        assertEquals("failed", media.getOcrStatus());
        assertEquals("MinIO unavailable", media.getOcrError());
        verify(ocrResultRepository).save(any(OcrResult.class));
    }

    @Test
    void processAutoClassifiesPendingMediaAfterOcr() {
        UUID mediaId = UUID.randomUUID();
        UUID classifiedSubjectId = UUID.randomUUID();
        Media media = media(mediaId);
        media.setSubjectId(null);
        media.setClassificationStatus("pending");

        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));
        when(objectStorageService.download("user/subject/object.jpg")).thenReturn(new byte[] {1, 2});
        when(ocrEngine.extractText(any(), eq("image/jpeg"), eq("notes.jpg"))).thenReturn("Process Scheduling OS");
        when(ocrEngine.name()).thenReturn("test-engine");
        when(ocrResultRepository.findByMediaId(mediaId)).thenReturn(Optional.empty());
        when(ocrResultRepository.save(any(OcrResult.class))).thenAnswer(invocation -> {
            OcrResult result = invocation.getArgument(0);
            result.setId(UUID.randomUUID());
            return result;
        });
        when(mediaRepository.findFirstByUserIdAndSubjectIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(
                eq(media.getUserId()), any(Instant.class))).thenReturn(Optional.empty());
        when(subjectSuggestionService.classifyAndResolveSubjectFromOcrText(
                media.getUserId(), "Process Scheduling OS", null)).thenReturn(Optional.of(classifiedSubjectId));

        ocrTransactionService.process(mediaId);

        assertEquals("completed", media.getOcrStatus());
        assertEquals(classifiedSubjectId, media.getSubjectId());
        assertEquals("completed", media.getClassificationStatus());
    }

    @Test
    void processMarksPendingMediaUnassignedWhenClassifierReturnsEmpty() {
        UUID mediaId = UUID.randomUUID();
        Media media = media(mediaId);
        media.setSubjectId(null);
        media.setClassificationStatus("pending");

        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));
        when(objectStorageService.download("user/subject/object.jpg")).thenReturn(new byte[] {1, 2});
        when(ocrEngine.extractText(any(), eq("image/jpeg"), eq("notes.jpg"))).thenReturn("...");
        when(ocrEngine.name()).thenReturn("test-engine");
        when(ocrResultRepository.findByMediaId(mediaId)).thenReturn(Optional.empty());
        when(ocrResultRepository.save(any(OcrResult.class))).thenAnswer(invocation -> {
            OcrResult result = invocation.getArgument(0);
            result.setId(UUID.randomUUID());
            return result;
        });
        when(mediaRepository.findFirstByUserIdAndSubjectIdIsNotNullAndCreatedAtAfterOrderByCreatedAtDesc(
                eq(media.getUserId()), any(Instant.class))).thenReturn(Optional.empty());
        when(subjectSuggestionService.classifyAndResolveSubjectFromOcrText(
                media.getUserId(), "...", null)).thenReturn(Optional.empty());

        ocrTransactionService.process(mediaId);

        assertEquals("completed", media.getOcrStatus());
        assertNull(media.getSubjectId());
        assertEquals("unassigned", media.getClassificationStatus());
    }

    private Media media(UUID mediaId) {
        return Media.builder()
                .id(mediaId)
                .userId(UUID.randomUUID())
                .subjectId(UUID.randomUUID())
                .fileName("notes.jpg")
                .storedName("object.jpg")
                .contentType("image/jpeg")
                .sizeBytes(2L)
                .storagePath("user/subject/object.jpg")
                .url("object.jpg")
                .build();
    }
}
