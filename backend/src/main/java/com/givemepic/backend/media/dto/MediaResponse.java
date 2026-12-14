package com.givemepic.backend.media.dto;

import com.givemepic.backend.media.entity.Media;

import java.time.Instant;
import java.util.UUID;

public record MediaResponse(
        UUID id,
        UUID subjectId,
        String fileName,
        String contentType,
        long sizeBytes,
        String caption,
        String url,
        String ocrStatus,
        String ocrError,
        String embeddingStatus,
        String embeddingError,
        String classificationStatus,
        Instant createdAt,
        String sourceType,
        int totalPageCount,
        int processedPageCount,
        boolean truncated,
        String ocrWarning,
        String fileUrl
) {
    public static MediaResponse from(Media media) {
        return from(media, media.getUrl());
    }

    public static MediaResponse from(Media media, String url) {
        String sourceType = media.getSourceType() != null ? media.getSourceType() : "image";
        int totalPages = media.getTotalPageCount() != null ? media.getTotalPageCount() : 1;
        int processedPages = media.getProcessedPageCount() != null ? media.getProcessedPageCount() : 1;
        return new MediaResponse(
                media.getId(),
                media.getSubjectId(),
                media.getFileName(),
                media.getContentType(),
                media.getSizeBytes(),
                media.getCaption(),
                url,
                media.getOcrStatus(),
                media.getOcrError(),
                media.getEmbeddingStatus(),
                media.getEmbeddingError(),
                media.getClassificationStatus(),
                media.getCreatedAt(),
                sourceType,
                totalPages,
                processedPages,
                media.isTruncated(),
                media.getOcrWarning(),
                "/api/media/" + media.getId() + "/file"
        );
    }
}
