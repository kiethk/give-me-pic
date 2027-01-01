# RAG Pipeline Diagram (Batch 2)

Sơ đồ luồng **Hybrid Search + Multi-turn Query Rewrite + Grounded Citations** của `give-me-pic` (`backend/`), xuất song ngữ dạng monochrome chuẩn Draw.io (`.drawio` + `.svg`, canvas thuần không chứa tiêu đề/chú thích bên trong).

## Files

| Phiên bản | Draw.io | SVG |
|---|---|---|
| Tiếng Việt (`vi/`) | [rag-pipeline.drawio](vi/rag-pipeline.drawio) | [rag-pipeline.svg](vi/rag-pipeline.svg) |
| English (`en/`) | [rag-pipeline.drawio](en/rag-pipeline.drawio) | [rag-pipeline.svg](en/rag-pipeline.svg) |

Tái sinh lại bằng script:

```powershell
python docs/diagrams/rag-pipeline/generate_rag_pipeline.py
```

## Kiến trúc Hybrid RAG (đã qua review `doubt-driven`)

1. **Kiểm tra quyền sở hữu & lịch sử (`sessionId`):** Xác thực `sessionId` thuộc `userId` **trước khi trừ quota** (trả `404` nếu sai), đọc tối đa **6 tin nhắn gần nhất** trước khi lưu câu hỏi mới (tie-break theo `role` + `id`, cắt theo ngân sách `2,500` ký tự ưu tiên lượt mới nhất).
2. **Multi-turn Query Rewrite (chỉ chạy ở Lượt 2+):**
   - **Lượt 1:** bỏ qua rewrite (**0 lần gọi LLM thêm**).
   - **Lượt 2+:** gọi LLM viết lại câu hỏi độc lập với cô lập XML chống prompt injection; **fail-open** về câu hỏi gốc nếu lỗi/quá dài.
3. **Hybrid Retrieval song song (Vector + Keyword FTS):**
   - **Vector Search (`pgvector`):** `gemini-embedding-001` (`768`-dim L2-normalized), toán tử `<=>` (cosine distance), lấy top-`max(20, limit * 4)`.
   - **Keyword FTS (`GIN Index` — Flyway `V20`):** `to_tsvector('simple', coalesce(content, ''))` dạng `OR`, lọc stopword Việt/Anh, loại token chỉ toàn dấu `_`, bỏ qua khi truy vấn không còn token hợp lệ, và **`JOIN chunk_embeddings`** để luôn có cosine `distance` thật.
4. **Hợp nhất RRF & Lọc ngưỡng:**
   - Công thức: `rrfScore = 0.7 / (60 + vectorRank) + 0.3 / (60 + keywordRank)`.
   - Lọc đơn điệu cho chat: giữ chunk có `distance <= 0.72` hoặc (`keywordMatched && distance <= 0.80`).
5. **Sinh câu trả lời & Trích dẫn nguồn:**
   - Cô lập `<conversation_history>` và `<document_content id="..." source="..." [page="..."]>` (thoát thẻ đóng chống breakout prompt injection).
   - Stream SSE, lưu `chat_messages` + `message_citations` (kèm `distance`, `page`, `bbox`), cập nhật `chat_sessions.updated_at = NOW()`.
6. **Lab nghiên cứu local (`ocr-test/` Tầng 4):** Endpoint `POST /api/dev/rag/inspect` bị khóa kép (`@Profile("dev & !prod & !production")` + `app.dev-rag-lab.enabled=false` mặc định), dùng chung logic chunking block để soi trực tiếp điểm `Vector / Keyword / RRF` và câu hỏi đã viết lại.
