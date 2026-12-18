package com.givemepic.backend.studio.repository;

import com.givemepic.backend.studio.dto.StudyGuideSummary;
import com.givemepic.backend.studio.entity.StudyGuide;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StudyGuideRepository extends JpaRepository<StudyGuide, UUID> {

    Optional<StudyGuide> findByIdAndUserId(UUID id, UUID userId);

    long countByUserIdAndStatus(UUID userId, String status);

    List<StudyGuide> findByStatusAndUpdatedAtBefore(String status, Instant cutoff);

    @Query("""
            SELECT new com.givemepic.backend.studio.dto.StudyGuideSummary(
                g.id,
                g.subjectId,
                g.title,
                g.status,
                g.errorMessage,
                g.updatedAt
            )
            FROM StudyGuide g
            WHERE g.userId = :userId
            ORDER BY g.updatedAt DESC
            """)
    List<StudyGuideSummary> findOverviewByUserId(@Param("userId") UUID userId);

    @Query("""
            SELECT new com.givemepic.backend.studio.dto.StudyGuideSummary(
                g.id,
                g.subjectId,
                g.title,
                g.status,
                g.errorMessage,
                g.updatedAt
            )
            FROM StudyGuide g
            WHERE g.userId = :userId
              AND g.subjectId = :subjectId
            ORDER BY g.updatedAt DESC
            """)
    List<StudyGuideSummary> findOverviewByUserIdAndSubjectId(
            @Param("userId") UUID userId,
            @Param("subjectId") UUID subjectId
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE study_guides
            SET status = 'failed',
                error_message = :errorMessage,
                updated_at = now()
            WHERE id = :id
              AND status = 'generating'
            """, nativeQuery = true)
    int markFailedIfGenerating(
            @Param("id") UUID id,
            @Param("errorMessage") String errorMessage
    );
}
