import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    consumePendingUploadFiles,
    consumePendingUploadPayload,
    getPendingUploadFiles,
    setPendingUploadFiles,
    subscribePendingUploadPayload,
    type PendingUploadPayload,
} from "./pending-upload-store.ts";

describe("pending-upload-store", () => {
    it("round-trips files with explicit subjectId and clears after consume", () => {
        const f1 = new File(["a"], "board.jpg", { type: "image/jpeg" });
        const f2 = new File(["b"], "slides.pdf", { type: "application/pdf" });

        setPendingUploadFiles([f1, f2], "sub-123");
        assert.equal(getPendingUploadFiles().length, 2);

        const consumed = consumePendingUploadPayload();
        assert.equal(consumed.files.length, 2);
        assert.equal(consumed.subjectId, "sub-123");

        const afterConsume = consumePendingUploadPayload();
        assert.equal(afterConsume.files.length, 0);
        assert.equal(afterConsume.subjectId, undefined);
    });

    it("preserves explicit null subjectId (AI auto-sort) distinct from undefined", () => {
        const f = new File(["x"], "note.png", { type: "image/png" });
        setPendingUploadFiles([f], null);

        const consumed = consumePendingUploadPayload();
        assert.equal(consumed.files.length, 1);
        assert.equal("subjectId" in consumed, true);
        assert.equal(consumed.subjectId, null);
    });

    it("notifies payload subscribers and supports unsubscribe", () => {
        const received: PendingUploadPayload[] = [];
        const unsub = subscribePendingUploadPayload((payload) => {
            received.push(payload);
        });

        const f = new File(["z"], "doc.docx", {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        setPendingUploadFiles([f], "sub-99");
        unsub();
        setPendingUploadFiles([f], "sub-100");

        assert.equal(received.length, 1);
        assert.equal(received[0].subjectId, "sub-99");
        assert.equal(consumePendingUploadFiles().length, 1);
    });
});
