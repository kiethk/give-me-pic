package com.givemepic.backend.media.repository;

import com.givemepic.backend.media.entity.MediaBlock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MediaBlockRepository extends JpaRepository<MediaBlock, UUID> {

    List<MediaBlock> findByMediaIdOrderByPageNumberAscBlockIndexAsc(UUID mediaId);

    List<MediaBlock> findByMediaIdInOrderByMediaIdAscPageNumberAscBlockIndexAsc(Collection<UUID> mediaIds);

    Optional<MediaBlock> findByIdAndMediaId(UUID id, UUID mediaId);

    List<MediaBlock> findByIdIn(Collection<UUID> ids);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM MediaBlock b WHERE b.mediaId = :mediaId")
    void deleteByMediaId(@Param("mediaId") UUID mediaId);

    @Query("SELECT b.croppedStoragePath FROM MediaBlock b WHERE b.mediaId = :mediaId AND b.croppedStoragePath IS NOT NULL")
    List<String> findCroppedPathsByMediaId(@Param("mediaId") UUID mediaId);
}
