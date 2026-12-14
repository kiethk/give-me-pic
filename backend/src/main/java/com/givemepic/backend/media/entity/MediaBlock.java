package com.givemepic.backend.media.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(
        name = "media_blocks",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_media_blocks_order",
                columnNames = {"media_id", "page_number", "block_index"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MediaBlock {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "media_id", nullable = false)
    private UUID mediaId;

    @Column(name = "ocr_result_id", nullable = false)
    private UUID ocrResultId;

    @Column(name = "page_number", nullable = false)
    @Builder.Default
    private Integer pageNumber = 1;

    @Column(name = "block_index", nullable = false)
    private Integer blockIndex;

    @Column(name = "block_type", nullable = false, length = 30)
    private String blockType;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "bbox_json", columnDefinition = "jsonb")
    private List<Double> bboxJson;

    @Column(name = "cropped_storage_path", columnDefinition = "TEXT")
    private String croppedStoragePath;

    @Column(name = "content_markdown", nullable = false, columnDefinition = "TEXT")
    private String contentMarkdown;

    @Column(name = "ocr_engine", nullable = false, length = 30)
    private String ocrEngine;

    @Column(name = "confidence_score")
    private Float confidenceScore;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }
}
