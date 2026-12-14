package com.givemepic.backend.chat.dto;

import java.util.List;
import java.util.UUID;

public record CitationResponse(
        UUID chunkId,
        UUID mediaId,
        String fileName,
        String imageUrl,
        Double similarityScore,
        String sourceType,
        Integer pageNumber,
        UUID blockId,
        List<Double> bbox,
        String croppedImageUrl
) {}
