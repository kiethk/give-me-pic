import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatCitation } from "./api-client.ts";
import { deduplicateCitations } from "./citation-helpers.ts";

function makeCitation(overrides: Partial<ChatCitation>): ChatCitation {
    return {
        chunkId: "chunk-1",
        mediaId: "media-1",
        fileName: "lecture.pdf",
        imageUrl: "/api/media/media-1/image",
        similarityScore: 0.5,
        sourceType: "pdf",
        pageNumber: 1,
        blockId: "block-1",
        ...overrides,
    };
}

describe("deduplicateCitations", () => {
    it("deduplicates entries with identical mediaId, blockId, and pageNumber and keeps the lower similarityScore", () => {
        const first = makeCitation({ chunkId: "c-1", similarityScore: 0.42 });
        const second = makeCitation({ chunkId: "c-2", similarityScore: 0.18 });
        const third = makeCitation({ chunkId: "c-3", similarityScore: 0.31 });

        const result = deduplicateCitations([first, second, third]);
        assert.equal(result.length, 1);
        assert.equal(result[0].chunkId, "c-2");
        assert.equal(result[0].similarityScore, 0.18);
    });

    it("keeps the first entry when duplicate scores tie or are non-finite", () => {
        const first = makeCitation({ chunkId: "c-1", similarityScore: null });
        const second = makeCitation({ chunkId: "c-2", similarityScore: undefined });
        const third = makeCitation({ chunkId: "c-3", similarityScore: Number.NaN });

        const result = deduplicateCitations([first, second, third]);
        assert.equal(result.length, 1);
        assert.equal(result[0].chunkId, "c-1");
    });

    it("prefers a finite similarityScore over null/undefined", () => {
        const first = makeCitation({ chunkId: "c-1", similarityScore: null });
        const second = makeCitation({ chunkId: "c-2", similarityScore: 0.9 });

        const result = deduplicateCitations([first, second]);
        assert.equal(result.length, 1);
        assert.equal(result[0].chunkId, "c-2");
    });

    it("preserves distinct blocks and pages from the same mediaId", () => {
        const a = makeCitation({ chunkId: "c-1", blockId: "block-1", pageNumber: 1 });
        const b = makeCitation({ chunkId: "c-2", blockId: "block-2", pageNumber: 1 });
        const c = makeCitation({ chunkId: "c-3", blockId: "block-1", pageNumber: 2 });
        const d = makeCitation({ chunkId: "c-4", blockId: null, pageNumber: null });
        const e = makeCitation({ chunkId: "c-5", blockId: null, pageNumber: null, similarityScore: 0.1 });

        const result = deduplicateCitations([a, b, c, d, e]);
        assert.equal(result.length, 4);
        assert.deepEqual(
            result.map((item) => item.chunkId),
            ["c-1", "c-2", "c-3", "c-5"],
        );
    });

    it("returns an empty array for empty input", () => {
        assert.deepEqual(deduplicateCitations([]), []);
    });
});
