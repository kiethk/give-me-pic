package com.givemepic.backend.studio.service;

import com.givemepic.backend.chat.dto.CitationResponse;
import com.givemepic.backend.media.entity.Media;
import com.givemepic.backend.media.entity.MediaBlock;
import com.givemepic.backend.media.repository.MediaBlockRepository;
import com.givemepic.backend.media.repository.MediaRepository;
import com.givemepic.backend.studio.dto.StoredCitationRef;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class StudioCitationHydrator {

    private final MediaRepository mediaRepository;
    private final MediaBlockRepository mediaBlockRepository;

    public CitationContext loadContext(UUID userId, Collection<UUID> mediaIds, Collection<UUID> blockIds) {
        Set<UUID> uniqueMediaIds = mediaIds == null
                ? Set.of()
                : mediaIds.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        Set<UUID> uniqueBlockIds = blockIds == null
                ? Set.of()
                : blockIds.stream().filter(Objects::nonNull).collect(Collectors.toSet());

        Map<UUID, Media> mediaById = uniqueMediaIds.isEmpty()
                ? Map.of()
                : mediaRepository.findByIdInAndUserId(uniqueMediaIds, userId).stream()
                        .collect(Collectors.toMap(Media::getId, Function.identity()));

        Map<UUID, MediaBlock> blocksById = uniqueBlockIds.isEmpty()
                ? Map.of()
                : mediaBlockRepository.findByIdIn(uniqueBlockIds).stream()
                        .collect(Collectors.toMap(MediaBlock::getId, Function.identity()));

        return new CitationContext(mediaById, blocksById);
    }

    public List<CitationResponse> hydrateGuideCitations(UUID userId, List<StoredCitationRef> storedRefs) {
        if (storedRefs == null || storedRefs.isEmpty()) {
            return List.of();
        }
        Set<UUID> mediaIds = new HashSet<>();
        Set<UUID> blockIds = new HashSet<>();
        for (StoredCitationRef ref : storedRefs) {
            if (ref.mediaId() != null) {
                mediaIds.add(ref.mediaId());
            }
            if (ref.blockId() != null) {
                blockIds.add(ref.blockId());
            }
        }
        CitationContext ctx = loadContext(userId, mediaIds, blockIds);
        List<CitationResponse> result = new ArrayList<>(storedRefs.size());
        for (StoredCitationRef ref : storedRefs) {
            CitationResponse hydrated = ctx.toCitationResponse(
                    ref.mediaId(),
                    ref.blockId(),
                    ref.pageNumber()
            );
            if (hydrated != null) {
                result.add(hydrated);
            }
        }
        return result;
    }

    public record CitationContext(
            Map<UUID, Media> mediaById,
            Map<UUID, MediaBlock> blocksById
    ) {
        public CitationResponse toCitationResponse(UUID mediaId, UUID blockId, Integer fallbackPageNumber) {
            if (mediaId == null) {
                return null;
            }
            Media media = mediaById.get(mediaId);
            if (media == null) {
                return null;
            }
            MediaBlock block = (blockId != null) ? blocksById.get(blockId) : null;
            if (block != null && !mediaId.equals(block.getMediaId())) {
                block = null;
            }
            List<Double> bbox = (block != null && block.getBboxJson() != null && block.getBboxJson().size() == 4)
                    ? block.getBboxJson()
                    : null;
            String croppedImageUrl = (block != null
                    && block.getCroppedStoragePath() != null
                    && !block.getCroppedStoragePath().isBlank())
                    ? "/api/media/" + mediaId + "/blocks/" + block.getId() + "/crop"
                    : null;
            Integer resolvedPageNumber = (block != null && block.getPageNumber() != null)
                    ? block.getPageNumber()
                    : fallbackPageNumber;
            String resolvedSourceType = media.getSourceType() != null ? media.getSourceType() : "image";

            return new CitationResponse(
                    null,
                    mediaId,
                    media.getFileName(),
                    "/api/media/" + mediaId + "/image",
                    null,
                    resolvedSourceType,
                    resolvedPageNumber,
                    block != null ? block.getId() : null,
                    bbox,
                    croppedImageUrl
            );
        }
    }
}
