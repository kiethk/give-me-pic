package com.givemepic.backend.chat.dto;

import java.util.UUID;

public record SimilaritySearchResponse(
        UUID chunkId,
        UUID mediaId,
        String fileName,
        String storagePath,
        String content,
        int chunkIndex,
        double distance,
        String sourceType,
        Integer pageNumber,
        UUID blockId) {

    public SimilaritySearchResponse(
            UUID chunkId,
            UUID mediaId,
            String fileName,
            String storagePath,
            String content,
            int chunkIndex,
            double distance) {
        this(chunkId, mediaId, fileName, storagePath, content, chunkIndex, distance, "image", null, null);
    }
}
