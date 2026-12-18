package com.givemepic.backend.studio.dto;

import com.givemepic.backend.chat.dto.CitationResponse;

import java.util.List;
import java.util.UUID;

public record QuizQuestionResponse(
        UUID id,
        int questionIndex,
        String questionMarkdown,
        List<String> options,
        int correctOptionIndex,
        String explanationMarkdown,
        CitationResponse citation
) {
}
