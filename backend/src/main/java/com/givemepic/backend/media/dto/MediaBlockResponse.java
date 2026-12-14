package com.givemepic.backend.media.dto;

import com.givemepic.backend.media.entity.MediaBlock;

import java.util.List;
import java.util.UUID;

public record MediaBlockResponse(
        UUID id,
        int pageNumber,
        int blockIndex,
        String blockType,
        List<Double> bbox,
        String croppedImageUrl,
        String contentMarkdown,
        String ocrEngine,
        Float confidenceScore
) {
    public static MediaBlockResponse from(MediaBlock block) {
        String croppedUrl = block.getCroppedStoragePath() != null && !block.getCroppedStoragePath().isBlank()
                ? "/api/media/" + block.getMediaId() + "/blocks/" + block.getId() + "/crop"
                : null;
        return new MediaBlockResponse(
                block.getId(),
                block.getPageNumber() != null ? block.getPageNumber() : 1,
                block.getBlockIndex() != null ? block.getBlockIndex() : 0,
                block.getBlockType(),
                block.getBboxJson(),
                croppedUrl,
                block.getContentMarkdown(),
                block.getOcrEngine(),
                block.getConfidenceScore()
        );
    }
}
