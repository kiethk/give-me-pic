package com.givemepic.backend.media.service;

import com.givemepic.backend.billing.service.QuotaService;
import com.givemepic.backend.media.dto.MediaResponse;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.event.EmbeddingRetryRequestedEvent;
import com.givemepic.backend.media.event.MediaUploadedEvent;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.media.storage.ObjectStorageService;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MediaServiceTests {

    @Mock
    private MediaRepository mediaRepository;
    @Mock
    private MediaBlockRepository mediaBlockRepository;
    @Mock
    private SubjectRepository subjectRepository;
    @Mock
    private ObjectStorageService objectStorageService;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private QuotaService quotaService;

    @InjectMocks
    private MediaService mediaService;

    @Test
    void upload_IdempotentPreCheck_ReturnsImageProxyUrl() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        UUID clientUploadId = UUID.randomUUID();
        Media existing = sampleMedia(userId, mediaId, clientUploadId);

        when(mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId))
                .thenReturn(Optional.of(existing));

        MockMultipartFile file = new MockMultipartFile("file", "note.png", "image/png", "img".getBytes(StandardCharsets.UTF_8));
        MediaResponse response = mediaService.upload(userId, null, null, clientUploadId, file);

        assertThat(response.url()).isEqualTo("/api/media/" + mediaId + "/image");
        verify(objectStorageService, never()).createDownloadUrl(any());
    }

    @Test
    void upload_IdempotentRaceCatch_ReturnsImageProxyUrl() {
        UUID userId = UUID.randomUUID();
        UUID subjectId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        UUID clientUploadId = UUID.randomUUID();
        Media existing = sampleMedia(userId, mediaId, clientUploadId);

        when(subjectRepository.findByIdAndUserId(subjectId, userId))
                .thenReturn(Optional.of(Subject.builder().id(subjectId).userId(userId).name("Math").build()));
        when(mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(existing));
        when(mediaRepository.save(any(Media.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate client_upload_id"));

        MockMultipartFile file = new MockMultipartFile("file", "note.png", "image/png", "img".getBytes(StandardCharsets.UTF_8));
        org.springframework.test.util.ReflectionTestUtils.setField(mediaService, "maxFileSizeBytes", 20_971_520L);

        MediaResponse response = mediaService.upload(userId, subjectId, null, clientUploadId, file);

        assertThat(response.url()).isEqualTo("/api/media/" + mediaId + "/image");
        verify(objectStorageService, never()).createDownloadUrl(any());
    }

    @Test
    void confirmUpload_IdempotentPreCheck_ReturnsImageProxyUrl() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        UUID clientUploadId = UUID.randomUUID();
        Media existing = sampleMedia(userId, mediaId, clientUploadId);

        when(mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId))
                .thenReturn(Optional.of(existing));

        MediaResponse response = mediaService.confirmUpload(
                userId, null, null, clientUploadId,
                "users/" + userId + "/unsorted/note.png",
                "note.png", "image/png", "image", 128L
        );

        assertThat(response.url()).isEqualTo("/api/media/" + mediaId + "/image");
        verify(objectStorageService, never()).createDownloadUrl(any());
    }

    @Test
    void confirmUpload_IdempotentRaceCatch_ReturnsImageProxyUrl() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        UUID clientUploadId = UUID.randomUUID();
        Media existing = sampleMedia(userId, mediaId, clientUploadId);
        String objectKey = "users/" + userId + "/unsorted/note.png";

        org.springframework.test.util.ReflectionTestUtils.setField(mediaService, "maxFileSizeBytes", 20_971_520L);
        when(mediaRepository.findByUserIdAndClientUploadId(userId, clientUploadId))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(existing));
        when(objectStorageService.getObjectSize(objectKey)).thenReturn(128L);
        when(objectStorageService.downloadRange(eq(objectKey), anyLong(), anyLong()))
                .thenReturn(new byte[]{(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A});
        when(mediaRepository.save(any(Media.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate client_upload_id"));

        MediaResponse response = mediaService.confirmUpload(
                userId, null, null, clientUploadId,
                objectKey, "note.png", "image/png", "image", 128L
        );

        assertThat(response.url()).isEqualTo("/api/media/" + mediaId + "/image");
        verify(objectStorageService, never()).createDownloadUrl(any());
    }

    @Test
    void retryProcessing_RejectsHealthyCompletedMediaWith409() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        Media media = sampleMedia(userId, mediaId, null);
        media.setOcrStatus("completed");
        media.setEmbeddingStatus("completed");
        media.setOcrWarning(null);
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));

        assertThatThrownBy(() -> mediaService.retryProcessing(userId, mediaId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);

        verify(mediaRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void retryProcessing_AllowsFailedOcrAndWarningAndResetsCounts() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        Media failedMedia = sampleMedia(userId, mediaId, null);
        failedMedia.setOcrStatus("failed");
        failedMedia.setOcrError("timeout");
        failedMedia.setOcrRetryCount(2);
        failedMedia.setEmbeddingStatus("failed");
        failedMedia.setEmbeddingRetryCount(1);
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(failedMedia));

        mediaService.retryProcessing(userId, mediaId);

        assertThat(failedMedia.getOcrStatus()).isEqualTo("pending");
        assertThat(failedMedia.getOcrError()).isNull();
        assertThat(failedMedia.getOcrRetryCount()).isZero();
        assertThat(failedMedia.getEmbeddingStatus()).isEqualTo("pending");
        assertThat(failedMedia.getEmbeddingRetryCount()).isZero();
        verify(eventPublisher).publishEvent(new MediaUploadedEvent(mediaId));

        Media warningMedia = sampleMedia(userId, mediaId, null);
        warningMedia.setOcrStatus("completed");
        warningMedia.setOcrWarning("Vision extraction failed; fell back to local OCR");
        warningMedia.setEmbeddingStatus("completed");
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(warningMedia));

        mediaService.retryProcessing(userId, mediaId);

        assertThat(warningMedia.getOcrStatus()).isEqualTo("pending");
        assertThat(warningMedia.getOcrWarning()).isNull();
    }

    @Test
    void retryProcessing_OnlyFailedEmbeddingPublishesEmbeddingEventWithoutRerunningOcr() {
        UUID userId = UUID.randomUUID();
        UUID mediaId = UUID.randomUUID();
        Media media = sampleMedia(userId, mediaId, null);
        media.setOcrStatus("completed");
        media.setOcrWarning(null);
        media.setEmbeddingStatus("failed");
        media.setEmbeddingError("429");
        media.setEmbeddingRetryCount(2);
        when(mediaRepository.findById(mediaId)).thenReturn(Optional.of(media));

        mediaService.retryProcessing(userId, mediaId);

        assertThat(media.getOcrStatus()).isEqualTo("completed");
        assertThat(media.getEmbeddingStatus()).isEqualTo("pending");
        assertThat(media.getEmbeddingError()).isNull();
        assertThat(media.getEmbeddingRetryCount()).isZero();
        verify(eventPublisher).publishEvent(new EmbeddingRetryRequestedEvent(mediaId));
        verify(eventPublisher, never()).publishEvent(new MediaUploadedEvent(mediaId));
    }

    private Media sampleMedia(UUID userId, UUID mediaId, UUID clientUploadId) {
        return Media.builder()
                .id(mediaId)
                .userId(userId)
                .fileName("note.png")
                .storedName("note.png")
                .contentType("image/png")
                .sizeBytes(128L)
                .storagePath("users/" + userId + "/unsorted/note.png")
                .url("users/" + userId + "/unsorted/note.png")
                .clientUploadId(clientUploadId)
                .build();
    }
}
