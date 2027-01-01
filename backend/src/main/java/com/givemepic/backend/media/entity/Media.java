package com.givemepic.backend.media.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "media_files")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Media {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "subject_id")
    private UUID subjectId;

    @Column(name = "classification_status", nullable = false, length = 20)
    @Builder.Default
    private String classificationStatus = "manual";

    @Column(name = "file_name", nullable = false, length = 255)
    private String fileName;

    @Column(name = "stored_name", nullable = false, length = 255)
    private String storedName;

    @Column(name = "content_type", length = 100)
    private String contentType;

    @Column(name = "size_bytes", nullable = false)
    private Long sizeBytes;

    @Column(length = 500)
    private String caption;

    @Column(name = "storage_path", nullable = false, length = 500)
    private String storagePath;

    @Column(name = "client_upload_id", unique = true)
    private UUID clientUploadId;

    @Column(name = "url", nullable = false, length = 500)
    private String url;

    @Column(name = "ocr_status", nullable = false, length = 20)
    @Builder.Default
    private String ocrStatus = "pending";

    @Column(name = "ocr_error")
    private String ocrError;

    @Column(name = "source_type", nullable = false, length = 20)
    @Builder.Default
    private String sourceType = "image";

    @Column(name = "total_page_count", nullable = false)
    @Builder.Default
    private Integer totalPageCount = 1;

    @Column(name = "processed_page_count", nullable = false)
    @Builder.Default
    private Integer processedPageCount = 1;

    @Column(name = "truncated", nullable = false)
    @Builder.Default
    private boolean truncated = false;

    @Column(name = "ocr_warning", columnDefinition = "TEXT")
    private String ocrWarning;

    @Column(name = "embedding_status", nullable = false, length = 20)
    @Builder.Default
    private String embeddingStatus = "pending";

    @Column(name = "embedding_error")
    private String embeddingError;

    @Column(name = "ocr_retry_count", nullable = false)
    @Builder.Default
    private int ocrRetryCount = 0;

    @Column(name = "embedding_retry_count", nullable = false)
    @Builder.Default
    private int embeddingRetryCount = 0;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
    }
}
