package com.givemepic.backend.studio.repository;

import com.givemepic.backend.studio.entity.QuizAttempt;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, UUID> {

    List<QuizAttempt> findByQuizIdAndUserIdOrderByCompletedAtDesc(UUID quizId, UUID userId);
}
