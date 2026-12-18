package com.givemepic.backend.studio.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.UUID;

public record SubmitQuizAttemptRequest(
        @NotEmpty(message = "answers are required")
        List<@Valid AnswerItem> answers
) {
    public record AnswerItem(
            @NotNull(message = "questionId is required")
            UUID questionId,

            @NotNull(message = "selectedOptionIndex is required")
            @Min(value = 0, message = "selectedOptionIndex must be between 0 and 3")
            @Max(value = 3, message = "selectedOptionIndex must be between 0 and 3")
            Integer selectedOptionIndex
    ) {
    }
}
