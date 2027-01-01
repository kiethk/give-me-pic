package com.givemepic.backend.chat.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure stateless helpers for Hybrid Search (Vector + Keyword FTS + RRF),
 * query tokenization, monotonic relevance filtering, and prompt tag escaping.
 */
public final class HybridSearchSupport {

    public static final int DEFAULT_RRF_K = 60;
    public static final double DEFAULT_VECTOR_WEIGHT = 0.7d;
    public static final double DEFAULT_KEYWORD_WEIGHT = 0.3d;
    public static final double VECTOR_RELEVANCE_THRESHOLD = 0.72d;
    public static final double KEYWORD_VECTOR_RELEVANCE_THRESHOLD = 0.80d;
    public static final int MAX_TSQUERY_TERMS = 12;

    // Alphanumeric Unicode only — deliberately excludes '_' so '___' never triggers PG tsquery syntax errors.
    private static final Pattern TOKEN_PATTERN = Pattern.compile("[\\p{L}\\p{N}]+");

    private static final Set<String> STOPWORDS = Set.of(
            // English
            "is", "to", "in", "of", "on", "at", "by", "as", "or", "an", "be", "it", "if",
            "the", "and", "for", "are", "but", "not", "you", "all", "can", "was", "were",
            "with", "this", "that", "from", "they", "what", "when", "where", "which", "who",
            "whom", "how", "why", "will", "would", "could", "should", "have", "has", "had",
            "does", "did", "about", "into", "your", "our", "their", "there", "here", "then",
            // Vietnamese
            "là", "của", "và", "các", "những", "trong", "cho", "với", "một", "được",
            "không", "này", "khi", "như", "về", "có", "mình", "bạn", "em", "thầy", "cô",
            "ơi", "giúp", "hỏi", "gì", "nào", "thế", "đi", "nhé", "nó", "đó", "đây",
            "rồi", "cũng", "đang", "sẽ", "đã", "từ", "tại", "vì", "nếu", "thì", "mà", "hay"
    );

    private HybridSearchSupport() {
    }

    public record SearchCandidate(
            UUID chunkId,
            UUID mediaId,
            String fileName,
            String storagePath,
            String content,
            int chunkIndex,
            double distance,
            String sourceType,
            Integer pageNumber,
            UUID blockId,
            double keywordScore
    ) {
    }

    public record FusedChunk(
            UUID chunkId,
            UUID mediaId,
            String fileName,
            String storagePath,
            String content,
            int chunkIndex,
            double distance,
            String sourceType,
            Integer pageNumber,
            UUID blockId,
            Integer vectorRank,
            Integer keywordRank,
            double keywordScore,
            double rrfScore
    ) {
    }

    /**
     * Extract up to {@value #MAX_TSQUERY_TERMS} meaningful lowercase Unicode alphanumeric terms.
     */
    public static List<String> extractQueryTerms(String rawQuery) {
        if (rawQuery == null || rawQuery.isBlank()) {
            return List.of();
        }
        Set<String> terms = new LinkedHashSet<>();
        Matcher matcher = TOKEN_PATTERN.matcher(rawQuery.toLowerCase(Locale.ROOT));
        while (matcher.find()) {
            String token = matcher.group();
            if (token.length() < 2 || STOPWORDS.contains(token)) {
                continue;
            }
            terms.add(token);
            if (terms.size() >= MAX_TSQUERY_TERMS) {
                break;
            }
        }
        return new ArrayList<>(terms);
    }

    /**
     * Build a safe OR-joined PostgreSQL {@code to_tsquery('simple', ?)} string.
     * Returns empty when no valid alphanumeric terms remain (caller must skip FTS).
     */
    public static Optional<String> buildOrTsQuery(String rawQuery) {
        List<String> terms = extractQueryTerms(rawQuery);
        if (terms.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(String.join(" | ", terms));
    }

    /**
     * Fuse vector and keyword ranked lists via Reciprocal Rank Fusion (RRF).
     * Every candidate must carry a true cosine {@code distance} so relevance gating stays monotonic.
     */
    public static List<FusedChunk> fuseRrf(
            List<SearchCandidate> vectorHits,
            List<SearchCandidate> keywordHits,
            double vectorWeight,
            double keywordWeight,
            int rrfK,
            int limit) {
        if (limit <= 0 || (vectorHits.isEmpty() && keywordHits.isEmpty())) {
            return List.of();
        }

        double safeVecW = Math.max(0.0d, vectorWeight);
        double safeKwW = Math.max(0.0d, keywordWeight);
        int safeK = Math.max(1, rrfK);

        Map<UUID, MutableHit> merged = new LinkedHashMap<>();

        for (int i = 0; i < vectorHits.size(); i++) {
            SearchCandidate c = vectorHits.get(i);
            MutableHit hit = merged.computeIfAbsent(c.chunkId(), k -> new MutableHit(c));
            hit.vectorRank = i + 1;
            hit.distance = c.distance();
        }

        for (int i = 0; i < keywordHits.size(); i++) {
            SearchCandidate c = keywordHits.get(i);
            MutableHit hit = merged.computeIfAbsent(c.chunkId(), k -> new MutableHit(c));
            hit.keywordRank = i + 1;
            hit.keywordScore = Math.max(hit.keywordScore, c.keywordScore());
            if (hit.vectorRank == null) {
                hit.distance = c.distance();
            }
        }

        List<FusedChunk> fused = new ArrayList<>(merged.size());
        for (MutableHit hit : merged.values()) {
            double rrf = 0.0d;
            if (hit.vectorRank != null) {
                rrf += safeVecW / (safeK + hit.vectorRank);
            }
            if (hit.keywordRank != null) {
                rrf += safeKwW / (safeK + hit.keywordRank);
            }
            SearchCandidate base = hit.base;
            fused.add(new FusedChunk(
                    base.chunkId(),
                    base.mediaId(),
                    base.fileName(),
                    base.storagePath(),
                    base.content(),
                    base.chunkIndex(),
                    hit.distance,
                    base.sourceType(),
                    base.pageNumber(),
                    base.blockId(),
                    hit.vectorRank,
                    hit.keywordRank,
                    hit.keywordScore,
                    rrf
            ));
        }

        fused.sort(Comparator.comparingDouble(FusedChunk::rrfScore).reversed()
                .thenComparingDouble(FusedChunk::distance));

        return fused.size() > limit ? fused.subList(0, limit) : fused;
    }

    /**
     * Monotonic relevance filter for chat context:
     * keep strong vector matches (distance &lt;= 0.72) or keyword-supported matches (distance &lt;= 0.80).
     */
    public static boolean isRelevantForChat(
            FusedChunk hit,
            double vectorThreshold,
            double keywordVectorThreshold) {
        if (!Double.isFinite(hit.distance())) {
            return false;
        }
        if (hit.distance() <= vectorThreshold) {
            return true;
        }
        return hit.keywordRank() != null && hit.distance() <= keywordVectorThreshold;
    }

    /**
     * Lightweight lexical overlap score used by the in-memory Dev RAG Lab.
     * Note: production PostgreSQL retrieval uses {@code ts_rank_cd} over the GIN index.
     */
    public static double computeTokenOverlapScore(List<String> queryTerms, String content) {
        if (queryTerms == null || queryTerms.isEmpty() || content == null || content.isBlank()) {
            return 0.0d;
        }
        String lower = content.toLowerCase(Locale.ROOT);
        int matchedTerms = 0;
        int totalOccurrences = 0;
        for (String term : queryTerms) {
            int idx = lower.indexOf(term);
            if (idx >= 0) {
                matchedTerms++;
                while (idx >= 0) {
                    totalOccurrences++;
                    idx = lower.indexOf(term, idx + term.length());
                }
            }
        }
        if (matchedTerms == 0) {
            return 0.0d;
        }
        double coverage = (double) matchedTerms / queryTerms.size();
        double tfBoost = Math.log1p(totalOccurrences);
        return Math.round((coverage * tfBoost) * 10000.0d) / 10000.0d;
    }

    /**
     * Neutralize opening/closing XML delimiter tags inside untrusted OCR or chat text
     * so content cannot break out of prompt boundaries.
     */
    public static String escapePromptTag(String text, String tagName) {
        if (text == null || text.isEmpty() || tagName == null || tagName.isBlank()) {
            return text == null ? "" : text;
        }
        Pattern tagPattern = Pattern.compile("</?\\s*" + Pattern.quote(tagName) + "\\b[^>]*>", Pattern.CASE_INSENSITIVE);
        return tagPattern.matcher(text).replaceAll(match ->
                match.group().replace("<", "&lt;").replace(">", "&gt;"));
    }

    private static final class MutableHit {
        final SearchCandidate base;
        double distance;
        Integer vectorRank;
        Integer keywordRank;
        double keywordScore;

        MutableHit(SearchCandidate base) {
            this.base = base;
            this.distance = base.distance();
            this.keywordScore = base.keywordScore();
        }
    }
}
