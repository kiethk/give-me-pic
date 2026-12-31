# OCR Pipeline Diagram

Sơ đồ luồng xử lý **Hybrid OCR 4 tầng** của `give-me-pic` (`ingestion-service`), xuất song ngữ dạng monochrome chuẩn Draw.io (`.drawio` + `.svg`, canvas thuần không chứa tiêu đề/chú thích bên trong).

## Files

| Phiên bản | Draw.io | SVG |
|---|---|---|
| Tiếng Việt (`vi/`) | [ocr-pipeline.drawio](vi/ocr-pipeline.drawio) | [ocr-pipeline.svg](vi/ocr-pipeline.svg) |
| English (`en/`) | [ocr-pipeline.drawio](en/ocr-pipeline.drawio) | [ocr-pipeline.svg](en/ocr-pipeline.svg) |

Tái sinh lại bằng script:

```powershell
python docs/diagrams/ocr-pipeline/generate_ocr_pipeline.py
```

## Kiến trúc Hybrid 4 tầng

1. **Tầng 1 — Native Parser (0 token, < 50 ms):** `PyMuPDF`, `python-docx`, `python-pptx` đọc thẳng văn bản số hóa sạch. Chỉ đẩy sang pipeline ảnh khi gặp trang scan hoặc lỗi font (`\ufffd`, PUA, `(cid:N)`).
2. **Tầng 2 — Tiền xử lý (`PIL + NumPy`):** Xoay EXIF trước khi chuyển RGB, nén nền trắng cho ảnh alpha, giới hạn cạnh dài `≤ 1600px` (`LANCZOS`), đo `blur` / `glare` / `luma`, làm nét `UnsharpMask` có điều kiện (`40 ≤ blur ≤ 100`).
3. **Tầng 3 — Layout & Router (`DocLayout-YOLO ONNX`):** Phát hiện vùng `title / text / table / equation / figure`, khử trùng chéo lớp bằng `_nms`, và áp dụng đầy đủ các luật chặn:
   - Lọc khối nhiễu UI/Taskbar (`area < 0.4%`, hoặc dải `caption` mỏng ngoài một `figure` lớn `area ≥ 25%`).
   - Luật #4 (Low-coverage fallback): nếu tổng diện tích các khung YOLO `< 15%` ảnh → bỏ cắt lẻ, gửi **1 lần nguyên ảnh** lên Gemini Vision.
   - Luật #5 (Multi-figure / handwritten guard): nếu `≥ 3` khung `figure` trên 1 trang (vở viết tay/bảng phấn) → gom về **1 lần nguyên ảnh** với prompt `default`.
   - Single-region Vision preservation: khi chỉ có 1 khối đi vào Gemini Vision → gửi **nguyên ảnh chưa cắt** để không bị lẹm cột/tiêu đề.
   - Chốt chặn chi phí: nếu `≥ 2` khối chữ không phải `figure` trượt PaddleOCR và chiếm đa số trang → gom về **1 lần gọi nguyên ảnh**.
   - Xử lý rỗng sạch: bỏ qua khối rỗng (không chèn `[Region text unavailable]`), từ chối ảnh đời thường trong `PROMPTS["figure"]`, và xem `HTTP 200` với `parts` rỗng (`0` output token) là `""`.
4. **Tầng 4 — Trích xuất & Xuất Markdown:**
   - **PaddleOCR Cục bộ (`PP-OCRv6`):** Chạy `enable_mkldnn=False`, tắt `UVDoc` / `doc_ori` / `textline_ori`, thêm viền `8px` (crop YOLO) + `12px` (viền trắng DBNet). Vùng chữ rõ (`conf ≥ 0.85`) đọc trực tiếp **0 token**.
   - **Gemini Vision (`gemini-3.1-flash-lite`):** Xử lý `figure`, `equation`, `table`, chữ mờ/tiếng Nhật (hoặc toàn ảnh khi tắt local ML trên Render Free 512 MB). Gom batch tối đa 4 khối/lần, prompt nhắc bỏ qua UI/Taskbar/bàn phím.
   - Đầu ra: `Markdown + BBox + Blocks` → đưa vào `Chunking → Embedding (RAG)`.

## Số liệu đo thực tế (`ocr-test`)

| Trường hợp test | Chế độ | Lần gọi LLM | Input / Output token | Chi phí ước tính |
|---|---|---:|---:|---:|
| Slide ảnh chụp laptop (tiếng Việt) | Pure Gemini (`HIGH`) | 1 | `1141 / 92` | `$0.000151` |
| Slide ảnh chụp laptop (tiếng Việt) | Pure Gemini (`MEDIUM`) | 1 | `617 / 92` | `$0.000098` |
| Sơ đồ ngữ pháp tiếng Nhật (trước khi lọc UI) | Hybrid (`MEDIUM`) | 2 | `1860 / 713` | `$0.000471` |
| Tài liệu chữ tiếng Anh rõ (sau khi vá padding + NMS) | Hybrid (PaddleOCR) | 0 | `0 / 0` | `$0.000000` |
