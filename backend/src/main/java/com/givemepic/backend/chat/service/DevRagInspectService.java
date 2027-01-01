package com.givemepic.backend.chat.service;

import com.givemepic.backend.chat.dto.SimilaritySearchResponse;
import com.givemepic.backend.media.service.ChunkCreationService;
import com.givemepic.backend.media.service.EmbeddingProvider;
import com.givemepic.backend.media.service.LlmProvider;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * In-memory RAG research lab service (dev-only & explicit opt-in via DEV_RAG_LAB_ENABLED=true).
 * Zero DB writes; reuses production chunking, embedding, RRF fusion, query rewrite, and prompt rules.
 */
@Service
@Profile("dev & !prod & !production")
@ConditionalOnProperty(name = "app.dev-rag-lab.enabled", havingValue = "true")
@RequiredArgsConstructor
public class DevRagInspectService {

    private static final int MAX_DOCUMENTS = 10;
    private static final int MAX_TOTAL_CHARS = 100_000;
    private static final int MAX_CHUNKS = 60;

    private final ChunkCreationService chunkCreationService;
    private final EmbeddingProvider embeddingProvider;
    private final LlmProvider llmProvider;
    private final ChatService chatService;

    public record DevBlockInput(String blockType, Integer pageNumber, String contentMarkdown) {
    }

    public record DevDocumentInput(String fileName, String content, List<DevBlockInput> blocks) {
    }

    public record DevRagInspectRequest(
            String question,
            List<ChatService.ConversationTurn> history,
            List<DevDocumentInput> documents,
            Integer topK,
            Double vectorWeight,
            Double keywordWeight,
            Boolean enableRewrite,
            Boolean generateAnswer
    ) {
    }

    public record DevRagLatency(
            long chunkMs,
            long rewriteMs,
            long embedMs,
            long searchMs,
            long llmMs,
            long totalMs
    ) {
    }

    public record DevRagChunkResult(
            int chunkIndex,
            String fileName,
            Integer pageNumber,
            String content,
            Integer vectorRank,
            double vectorDistance,
            Integer keywordRank,
            double keywordScore,
            double rrfScore,
            boolean passedThreshold
    ) {
    }

    public record DevRagInspectResponse(
            String model,
            String originalQuestion,
            String rewrittenQuery,
            boolean rewriteUsed,
            int totalChunksIndexed,
            String answer,
            DevRagLatency latency,
            List<DevRagChunkResult> chunks
    ) {
    }

    public String modelName() {
        return llmProvider.modelName();
    }

    public DevRagInspectResponse inspect(DevRagInspectRequest request) {
        long totalStart = System.nanoTime();
        if (request == null || request.question() == null || request.question().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "question is required");
        }
        List<DevDocumentInput> docs = request.documents() != null ? request.documents() : List.of();
        if (docs.size() > MAX_DOCUMENTS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many documents (max " + MAX_DOCUMENTS + ")");
        }

        int totalChars = 0;
        for (DevDocumentInput doc : docs) {
            if (doc.content() != null) {
                totalChars += doc.content().length();
            }
            if (doc.blocks() != null) {
                for (DevBlockInput b : doc.blocks()) {
                    if (b.contentMarkdown() != null) {
                        totalChars += b.contentMarkdown().length();
                    }
                }
            }
        }
        if (totalChars > MAX_TOTAL_CHARS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Input exceeds max " + MAX_TOTAL_CHARS + " chars");
        }

        int topK = request.topK() != null ? Math.max(1, Math.min(request.topK(), 20)) : 5;
        double vectorWeight = request.vectorWeight() != null ? Math.max(0.0d, Math.min(request.vectorWeight(), 1.0d)) : HybridSearchSupport.DEFAULT_VECTOR_WEIGHT;
        double keywordWeight = request.keywordWeight() != null ? Math.max(0.0d, Math.min(request.keywordWeight(), 1.0d)) : HybridSearchSupport.DEFAULT_KEYWORD_WEIGHT;
        boolean enableRewrite = request.enableRewrite() == null || request.enableRewrite();
        boolean generateAnswer = request.generateAnswer() == null || request.generateAnswer();
        List<ChatService.ConversationTurn> history = request.history() != null ? request.history() : List.of();

        // 1. Chunking
        long chunkStart = System.nanoTime();
        record IndexedChunk(UUID id, UUID mediaId, String fileName, int index, Integer pageNumber, String content) {
        }
        List<IndexedChunk> indexed = new ArrayList<>();
        for (DevDocumentInput doc : docs) {
            String safeName = (doc.fileName() != null && !doc.fileName().isBlank()) ? doc.fileName().trim() : "document";
            UUID mediaId = UUID.randomUUID();
            List<ChunkCreationService.ChunkPiece> pieces;
            if (doc.blocks() != null && !doc.blocks().isEmpty()) {
                List<ChunkCreationService.RawBlockInput> rawBlocks = doc.blocks().stream()
                        .map(b -> new ChunkCreationService.RawBlockInput(b.blockType(), b.pageNumber(), b.contentMarkdown()))
                        .toList();
                pieces = chunkCreationService.chunkRawBlocks(rawBlocks);
            } else {
                pieces = chunkCreationService.chunkPlainText(doc.content());
            }
            for (ChunkCreationService.ChunkPiece piece : pieces) {
                indexed.add(new IndexedChunk(UUID.randomUUID(), mediaId, safeName, indexed.size(), piece.pageNumber(), piece.content()));
                if (indexed.size() > MAX_CHUNKS) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chunk count exceeds max " + MAX_CHUNKS);
                }
            }
        }
        long chunkMs = elapsedMs(chunkStart);

        // 2. Optional Query Rewrite (only when history is non-empty)
        long rewriteStart = System.nanoTime();
        String effectiveQuery = request.question().trim();
        boolean rewriteUsed = false;
        if (enableRewrite && !history.isEmpty()) {
            String rewritten = chatService.rewriteQuery(history, request.question().trim());
            if (!rewritten.equals(request.question().trim())) {
                effectiveQuery = rewritten;
                rewriteUsed = true;
            }
        }
        long rewriteMs = elapsedMs(rewriteStart);

        // 3. Embeddings (query + chunks in one batch call)
        long embedStart = System.nanoTime();
        List<DevRagChunkResult> rankedResults = List.of();
        List<SimilaritySearchResponse> promptChunks = List.of();
        long searchMs = 0L;

        if (!indexed.isEmpty()) {
            List<String> textsToEmbed = new ArrayList<>(indexed.size() + 1);
            textsToEmbed.add(effectiveQuery);
            for (IndexedChunk c : indexed) {
                textsToEmbed.add(c.content());
            }
            List<List<Float>> vectors = embeddingProvider.embedBatch(textsToEmbed);
            long embedMs = elapsedMs(embedStart);

            // 4. In-memory Hybrid Search (Cosine + Token Overlap + RRF)
            long searchStart = System.nanoTime();
            List<Float> queryVec = vectors.get(0);
            List<String> queryTerms = HybridSearchSupport.extractQueryTerms(effectiveQuery);
            List<HybridSearchSupport.SearchCandidate> allCandidates = new ArrayList<>(indexed.size());
            for (int i = 0; i < indexed.size(); i++) {
                IndexedChunk c = indexed.get(i);
                double dist = cosineDistance(queryVec, vectors.get(i + 1));
                double kwScore = HybridSearchSupport.computeTokenOverlapScore(queryTerms, c.content());
                allCandidates.add(new HybridSearchSupport.SearchCandidate(
                        c.id(), c.mediaId(), c.fileName(), "", c.content(), c.index(), dist, "document", c.pageNumber(), null, kwScore));
            }

            List<HybridSearchSupport.SearchCandidate> vectorHits = allCandidates.stream()
                    .sorted(Comparator.comparingDouble(HybridSearchSupport.SearchCandidate::distance))
                    .toList();

            List<HybridSearchSupport.SearchCandidate> keywordHits = allCandidates.stream()
                    .filter(c -> c.keywordScore() > 0.0d)
                    .sorted(Comparator.comparingDouble(HybridSearchSupport.SearchCandidate::keywordScore).reversed()
                            .thenComparingDouble(HybridSearchSupport.SearchCandidate::distance))
                    .toList();

            List<HybridSearchSupport.FusedChunk> fused = HybridSearchSupport.fuseRrf(
                    vectorHits, keywordHits, vectorWeight, keywordWeight, HybridSearchSupport.DEFAULT_RRF_K, topK);

            rankedResults = fused.stream()
                    .map(hit -> new DevRagChunkResult(
                            hit.chunkIndex(),
                            hit.fileName(),
                            hit.pageNumber(),
                            hit.content(),
                            hit.vectorRank(),
                            round4(hit.distance()),
                            hit.keywordRank(),
                            round4(hit.keywordScore()),
                            round4(hit.rrfScore()),
                            HybridSearchSupport.isRelevantForChat(
                                    hit,
                                    HybridSearchSupport.VECTOR_RELEVANCE_THRESHOLD,
                                    HybridSearchSupport.KEYWORD_VECTOR_RELEVANCE_THRESHOLD)))
                    .toList();

            promptChunks = fused.stream()
                    .filter(hit -> HybridSearchSupport.isRelevantForChat(
                            hit,
                            HybridSearchSupport.VECTOR_RELEVANCE_THRESHOLD,
                            HybridSearchSupport.KEYWORD_VECTOR_RELEVANCE_THRESHOLD))
                    .map(hit -> new SimilaritySearchResponse(
                            hit.chunkId(), hit.mediaId(), hit.fileName(), "", hit.content(),
                            hit.chunkIndex(), hit.distance(), hit.sourceType(), hit.pageNumber(), null))
                    .toList();
            searchMs = elapsedMs(searchStart);

            // 5. Optional LLM Answer Generation
            long llmStart = System.nanoTime();
            String answer = "";
            if (generateAnswer) {
                String prompt = chatService.buildStudyPrompt(promptChunks, history, request.question().trim());
                answer = llmProvider.generateAnswer(prompt);
            }
            long llmMs = elapsedMs(llmStart);

            return new DevRagInspectResponse(
                    llmProvider.modelName(),
                    request.question().trim(),
                    effectiveQuery,
                    rewriteUsed,
                    indexed.size(),
                    answer,
                    new DevRagLatency(chunkMs, rewriteMs, embedMs, searchMs, llmMs, elapsedMs(totalStart)),
                    rankedResults
            );
        }

        long embedMs = elapsedMs(embedStart);
        long llmStart = System.nanoTime();
        String answer = generateAnswer
                ? llmProvider.generateAnswer(chatService.buildStudyPrompt(List.of(), history, request.question().trim()))
                : "";
        long llmMs = elapsedMs(llmStart);

        return new DevRagInspectResponse(
                llmProvider.modelName(),
                request.question().trim(),
                effectiveQuery,
                rewriteUsed,
                0,
                answer,
                new DevRagLatency(chunkMs, rewriteMs, embedMs, searchMs, llmMs, elapsedMs(totalStart)),
                rankedResults
        );
    }

    private static double cosineDistance(List<Float> a, List<Float> b) {
        if (a == null || b == null || a.size() != b.size() || a.isEmpty()) {
            return 1.0d;
        }
        double dot = 0.0d;
        double normA = 0.0d;
        double normB = 0.0d;
        for (int i = 0; i < a.size(); i++) {
            double va = a.get(i);
            double vb = b.get(i);
            dot += va * vb;
            normA += va * va;
            normB += vb * vb;
        }
        double denom = Math.sqrt(normA) * Math.sqrt(normB);
        if (denom == 0.0d || !Double.isFinite(denom)) {
            return 1.0d;
        }
        double sim = Math.max(-1.0d, Math.min(1.0d, dot / denom));
        return 1.0d - sim;
    }

    private static double round4(double value) {
        return Math.round(value * 10000.0d) / 10000.0d;
    }

    private static long elapsedMs(long startNano) {
        return Math.round((System.nanoTime() - startNano) / 1_000_000.0d);
    }
}
