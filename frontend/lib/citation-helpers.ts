import type { ChatCitation } from "./api-client.ts";

function normalizeSimilarityScore(score: number | null | undefined): number {
    return typeof score === "number" && Number.isFinite(score)
        ? score
        : Number.POSITIVE_INFINITY;
}

export function deduplicateCitations(citations: ChatCitation[]): ChatCitation[] {
    const byKey = new Map<string, ChatCitation>();

    for (const citation of citations) {
        const key = `${citation.mediaId}\u0000${citation.blockId ?? ""}\u0000${citation.pageNumber ?? ""}`;
        const existing = byKey.get(key);
        if (!existing) {
            byKey.set(key, citation);
            continue;
        }
        const candidateScore = normalizeSimilarityScore(citation.similarityScore);
        const existingScore = normalizeSimilarityScore(existing.similarityScore);
        if (candidateScore < existingScore) {
            byKey.set(key, citation);
        }
    }

    return Array.from(byKey.values());
}
