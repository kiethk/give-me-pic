package com.givemepic.backend.subject.service;

import com.givemepic.backend.common.ai.GeminiClientSupport;
import com.givemepic.backend.subject.dto.SuggestSubjectResponse;
import com.givemepic.backend.subject.entity.Subject;
import com.givemepic.backend.subject.repository.SubjectRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.*;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class SubjectSuggestionService {

    private static final Logger log = LoggerFactory.getLogger(SubjectSuggestionService.class);
    private static final int MAX_DIMENSION_PX = 1200;
    private static final int MAX_OCR_TEXT_CHARS = 2500;
    private static final int MIN_OCR_TEXT_CHARS = 8;
    private static final String[] SUBJECT_PALETTE = {
            "#0050cb", "#0891b2", "#059669", "#7c3aed",
            "#db2777", "#ea580c", "#ca8a04", "#374151"
    };

    private static final Pattern ID_PATTERN = Pattern.compile("\"matchedSubjectId\"\\s*:\\s*(?:\"([^\"]+)\"|null)", Pattern.CASE_INSENSITIVE);
    private static final Pattern NAME_PATTERN = Pattern.compile("\"suggestedName\"\\s*:\\s*(?:\"([^\"]+)\"|null)", Pattern.CASE_INSENSITIVE);
    private static final Pattern IS_NEW_PATTERN = Pattern.compile("\"isNew\"\\s*:\\s*(true|false)", Pattern.CASE_INSENSITIVE);

    private final SubjectRepository subjectRepository;
    private final GeminiClientSupport clientSupport;
    private final String apiKey;
    private final String model;
    private final TransactionTemplate requiresNewTx;
    private final ConcurrentHashMap<UUID, ReentrantLock> userLocks = new ConcurrentHashMap<>();

    @Autowired
    public SubjectSuggestionService(
            SubjectRepository subjectRepository,
            GeminiClientSupport clientSupport,
            PlatformTransactionManager transactionManager,
            @Value("${app.embedding.gemini-api-key:}") String apiKey,
            @Value("${app.ocr.model:gemini-3.1-flash-lite}") String model) {
        this.subjectRepository = subjectRepository;
        this.clientSupport = clientSupport;
        this.apiKey = apiKey;
        this.model = model;
        if (transactionManager != null) {
            TransactionTemplate template = new TransactionTemplate(transactionManager);
            template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.requiresNewTx = template;
        } else {
            this.requiresNewTx = null;
        }
    }

    SubjectSuggestionService(
            SubjectRepository subjectRepository,
            GeminiClientSupport clientSupport,
            String apiKey,
            String model) {
        this(subjectRepository, clientSupport, null, apiKey, model);
    }

    SubjectSuggestionService(
            SubjectRepository subjectRepository,
            RestClient restClient,
            String apiKey,
            String model) {
        this(subjectRepository, GeminiClientSupport.forStudio(restClient, apiKey), null, apiKey, model);
    }

    public SuggestSubjectResponse suggestSubject(UUID userId, byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length == 0) {
            return new SuggestSubjectResponse(null, null, false);
        }

        List<Subject> existingSubjects = subjectRepository.findByUserIdAndArchivedFalseOrderByCreatedAtDesc(userId);

        if (!clientSupport.isConfigured(apiKey)) {
            log.warn("Gemini API key is not configured, skipping subject suggestion");
            return new SuggestSubjectResponse(null, null, false);
        }

        try {
            byte[] processedImage = preprocessImage(rawBytes);
            String base64Image = Base64.getEncoder().encodeToString(processedImage);

            StringBuilder subjectsJson = new StringBuilder("[");
            for (int i = 0; i < existingSubjects.size(); i++) {
                Subject s = existingSubjects.get(i);
                subjectsJson.append(String.format("{\"id\":\"%s\",\"name\":\"%s\"}",
                        s.getId(), escapeJson(s.getName())));
                if (i < existingSubjects.size() - 1) {
                    subjectsJson.append(",");
                }
            }
            subjectsJson.append("]");

            String prompt = """
                    You are an intelligent academic assistant.
                    Below is the JSON list of the user's existing courses/subjects:
                    %s

                    Analyze the provided image of a lecture slide, document, or study note:
                    1. Check if the content is semantically related to one of the user's existing subjects above (consider synonyms, course codes, or related subtopics).
                       If it matches an existing subject, return that subject's exact id in "matchedSubjectId", the subject's name in "suggestedName", and set "isNew": false.
                    2. If the document is clearly a NEW course/subject not covered by any existing subject, suggest a concise and standard course title (in Vietnamese if the document is Vietnamese, otherwise English, max 50 chars), set "matchedSubjectId": null, "suggestedName": "<Course Title>", and "isNew": true.
                    3. If the image has no readable text or is not study-related, return "matchedSubjectId": null, "suggestedName": null, "isNew": false.

                    Return ONLY a single valid JSON object, without markdown blocks or explanation:
                    {"matchedSubjectId": "uuid or null", "suggestedName": "string or null", "isNew": true/false}
                    """.formatted(subjectsJson.toString());

            Map<String, Object> imagePart = Map.of(
                    "inlineData", Map.of(
                            "mimeType", "image/jpeg",
                            "data", base64Image));
            Map<String, Object> textPart = Map.of("text", prompt);

            Map<String, Object> response = clientSupport.generateContent(model, List.of(imagePart, textPart), apiKey);
            String rawText = clientSupport.extractFirstCandidateText(response, "Gemini subject suggestion").trim();

            return parseGeminiResponse(rawText, existingSubjects);

        } catch (Exception e) {
            log.error("Failed to suggest subject via Gemini: {}", e.getMessage(), e);
            return new SuggestSubjectResponse(null, null, false);
        }
    }

    /**
     * Classifies an uploaded slide into an existing or newly created subject using
     * its extracted OCR text (avoiding a second Vision API call).
     * Serializes per user so concurrent uploads never race to create duplicate subjects,
     * and optionally uses a recent subject (within 15 minutes) as a tie-breaker for
     * low-text slides (e.g. charts or equations).
     */
    public Optional<UUID> classifyAndResolveSubjectFromOcrText(UUID userId, String ocrText, UUID recentSubjectId) {
        ReentrantLock lock = userLocks.computeIfAbsent(userId, ignored -> new ReentrantLock());
        lock.lock();
        try {
            if (requiresNewTx != null) {
                return requiresNewTx.execute(status -> doClassifyAndResolve(userId, ocrText, recentSubjectId));
            }
            return doClassifyAndResolve(userId, ocrText, recentSubjectId);
        } catch (Exception ex) {
            log.error("Failed to auto-classify subject from OCR text for user {}: {}", userId, ex.getMessage(), ex);
            return Optional.empty();
        } finally {
            lock.unlock();
        }
    }

    private Optional<UUID> doClassifyAndResolve(UUID userId, String ocrText, UUID recentSubjectId) {
        List<Subject> existingSubjects = subjectRepository.findByUserIdAndArchivedFalseOrderByCreatedAtDesc(userId);
        Subject recentSubject = recentSubjectId == null ? null : existingSubjects.stream()
                .filter(s -> s.getId().equals(recentSubjectId))
                .findFirst()
                .orElse(null);

        String normalizedText = ocrText != null ? ocrText.trim() : "";
        if (normalizedText.length() < MIN_OCR_TEXT_CHARS) {
            return recentSubject != null ? Optional.of(recentSubject.getId()) : Optional.empty();
        }

        if (!clientSupport.isConfigured(apiKey)) {
            log.warn("Gemini client is not configured, skipping background subject classification");
            return recentSubject != null ? Optional.of(recentSubject.getId()) : Optional.empty();
        }

        String truncatedText = normalizedText.length() > MAX_OCR_TEXT_CHARS
                ? normalizedText.substring(0, MAX_OCR_TEXT_CHARS)
                : normalizedText;

        String subjectsJson = buildSubjectsJson(existingSubjects);
        String recentContextLine = recentSubject != null
                ? String.format(
                        "Recent classroom context: The user uploaded a slide to \"%s\" (id: \"%s\") within the last 15 minutes. Prefer this subject ONLY if the text below is short/ambiguous (such as a chart, formula, or code snippet) or clearly continues the same course. If the text clearly belongs to a different course, choose that other course or suggest a new subject name instead.",
                        escapeJson(recentSubject.getName()), recentSubject.getId())
                : "Recent classroom context: none.";

        String prompt = """
                You are an academic organizer classifying a lecture slide or study note from its OCR text.
                Existing user subjects (JSON):
                %s

                %s

                Extracted OCR text:
                \"\"\"
                %s
                \"\"\"

                Rules:
                1. If the text semantically belongs to one of the existing subjects (consider synonyms, course codes, Vietnamese/English equivalents, or subtopics), return that subject's exact id in "matchedSubjectId", its name in "suggestedName", and "isNew": false.
                2. If it clearly belongs to a NEW course/subject not covered by any existing subject, suggest a concise standard course title (Vietnamese if the text is Vietnamese, otherwise English, max 50 chars), set "matchedSubjectId": null, "suggestedName": "<Course Title>", and "isNew": true.
                3. If the text is unreadable/not study-related and cannot be classified, return "matchedSubjectId": null, "suggestedName": null, "isNew": false.

                Return ONLY a single valid JSON object without markdown or explanation:
                {"matchedSubjectId": "uuid or null", "suggestedName": "string or null", "isNew": true/false}
                """.formatted(subjectsJson, recentContextLine, truncatedText);

        Map<String, Object> response = clientSupport.generateContent(model, List.of(Map.of("text", prompt)), apiKey);
        String rawText = clientSupport.extractFirstCandidateText(response, "Gemini subject classifier").trim();
        SuggestSubjectResponse suggestion = parseGeminiResponse(rawText, existingSubjects);

        if (suggestion.matchedSubjectId() != null) {
            return Optional.of(suggestion.matchedSubjectId());
        }

        if (suggestion.isNew() && suggestion.suggestedName() != null && !suggestion.suggestedName().isBlank()) {
            String candidateName = suggestion.suggestedName().trim();
            if (candidateName.length() > 100) {
                candidateName = candidateName.substring(0, 100);
            }
            final String normalizedCandidate = candidateName;
            Optional<Subject> duplicate = existingSubjects.stream()
                    .filter(s -> s.getName() != null && s.getName().trim().equalsIgnoreCase(normalizedCandidate))
                    .findFirst();
            if (duplicate.isPresent()) {
                return Optional.of(duplicate.get().getId());
            }

            String colorHex = SUBJECT_PALETTE[existingSubjects.size() % SUBJECT_PALETTE.length];
            Subject created = subjectRepository.save(Subject.builder()
                    .userId(userId)
                    .name(normalizedCandidate)
                    .colorHex(colorHex)
                    .build());
            return Optional.of(created.getId());
        }

        return recentSubject != null ? Optional.of(recentSubject.getId()) : Optional.empty();
    }

    private String buildSubjectsJson(List<Subject> existingSubjects) {
        StringBuilder subjectsJson = new StringBuilder("[");
        for (int i = 0; i < existingSubjects.size(); i++) {
            Subject s = existingSubjects.get(i);
            subjectsJson.append(String.format("{\"id\":\"%s\",\"name\":\"%s\"}",
                    s.getId(), escapeJson(s.getName())));
            if (i < existingSubjects.size() - 1) {
                subjectsJson.append(",");
            }
        }
        subjectsJson.append("]");
        return subjectsJson.toString();
    }

    SuggestSubjectResponse parseGeminiResponse(String rawText, List<Subject> existingSubjects) {
        try {
            Matcher idMatcher = ID_PATTERN.matcher(rawText);
            String matchedIdStr = (idMatcher.find() && idMatcher.group(1) != null) ? idMatcher.group(1).trim() : null;

            Matcher nameMatcher = NAME_PATTERN.matcher(rawText);
            String suggestedName = (nameMatcher.find() && nameMatcher.group(1) != null) ? nameMatcher.group(1).trim() : null;

            Matcher isNewMatcher = IS_NEW_PATTERN.matcher(rawText);
            boolean isNew = isNewMatcher.find() && Boolean.parseBoolean(isNewMatcher.group(1));

            UUID matchedSubjectId = null;
            if (matchedIdStr != null && !matchedIdStr.isBlank() && !matchedIdStr.equalsIgnoreCase("null")) {
                try {
                    UUID parsedId = UUID.fromString(matchedIdStr.trim());
                    boolean exists = existingSubjects != null && existingSubjects.stream().anyMatch(s -> s.getId().equals(parsedId));
                    if (exists) {
                        matchedSubjectId = parsedId;
                        isNew = false;
                    }
                } catch (IllegalArgumentException ignored) {
                }
            }

            if (suggestedName != null && (suggestedName.equalsIgnoreCase("null") || suggestedName.isBlank())) {
                suggestedName = null;
            }

            return new SuggestSubjectResponse(matchedSubjectId, suggestedName, isNew);

        } catch (Exception e) {
            log.warn("Could not parse Gemini response: '{}'. Error: {}", rawText, e.getMessage());
            return new SuggestSubjectResponse(null, null, false);
        }
    }

    private byte[] preprocessImage(byte[] rawBytes) {
        try {
            BufferedImage original = ImageIO.read(new ByteArrayInputStream(rawBytes));
            if (original == null) {
                return rawBytes;
            }

            int w = original.getWidth();
            int h = original.getHeight();

            if (Math.max(w, h) > MAX_DIMENSION_PX) {
                double scale = (double) MAX_DIMENSION_PX / Math.max(w, h);
                int newW = (int) Math.round(w * scale);
                int newH = (int) Math.round(h * scale);

                BufferedImage scaled = new BufferedImage(newW, newH, BufferedImage.TYPE_INT_RGB);
                Graphics2D g = scaled.createGraphics();
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                g.drawImage(original, 0, 0, newW, newH, null);
                g.dispose();
                original = scaled;
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            if (!ImageIO.write(original, "jpeg", baos)) {
                return rawBytes;
            }
            return baos.toByteArray();

        } catch (IOException e) {
            log.warn("Failed to preprocess image, sending raw bytes: {}", e.getMessage());
            return rawBytes;
        }
    }

    private String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
