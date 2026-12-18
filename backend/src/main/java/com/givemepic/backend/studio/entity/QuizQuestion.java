package com.givemepic.backend.studio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.UUID;

@Entity
@Table(
        name = "quiz_questions",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_quiz_questions_order",
                columnNames = {"quiz_id", "question_index"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class QuizQuestion {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "quiz_id", nullable = false)
    private UUID quizId;

    @Column(name = "question_index", nullable = false)
    private Integer questionIndex;

    @Column(name = "question_markdown", nullable = false, columnDefinition = "TEXT")
    private String questionMarkdown;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "options_json", nullable = false, columnDefinition = "jsonb")
    private List<String> optionsJson;

    @Column(name = "correct_option_index", nullable = false)
    private Integer correctOptionIndex;

    @Column(name = "explanation_markdown", nullable = false, columnDefinition = "TEXT")
    private String explanationMarkdown;

    @Column(name = "source_media_id")
    private UUID sourceMediaId;

    @Column(name = "source_block_id")
    private UUID sourceBlockId;

    @Column(name = "source_page_number")
    private Integer sourcePageNumber;
}
