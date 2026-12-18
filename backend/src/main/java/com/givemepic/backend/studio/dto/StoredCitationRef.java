package com.givemepic.backend.studio.dto;

import java.util.UUID;

public record StoredCitationRef(
        UUID mediaId,
        UUID blockId,
        Integer pageNumber,
        String sourceType,
        String fileName
) {
}
