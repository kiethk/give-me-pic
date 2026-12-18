package com.givemepic.backend.studio.dto;

import java.util.UUID;

public record QuizAttemptAnswer(
        UUID questionId,
        int selectedOptionIndex,
        boolean correct
) {
}
