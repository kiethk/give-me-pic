from __future__ import annotations

import io
import zipfile
from pathlib import Path
from unittest.mock import MagicMock
from uuid import uuid4

import docx
import httpx
import pptx
import pymupdf as fitz
import pytest
from PIL import Image
from pptx.util import Inches

from app.config import Settings
from app.models import IngestionBlock
from app.parsers.zip_guard import parse_xml_safe, validate_zip_archive
from app.vision.gemini_vision import GeminiVisionClient, VisionRateLimitError
from app.vision.layout_detector import DetectedRegion
from app.vision.pipeline import IngestionPipeline


def _make_png_bytes(width: int = 200, height: int = 200, color: tuple[int, int, int] = (20, 40, 80)) -> bytes:
    img = Image.new("RGB", (width, height), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_zip_guard_rejects_zip_bomb_and_zip_slip(tmp_path: Path) -> None:
    # 1. Zip Slip with '..'
    slip_zip = tmp_path / "slip.zip"
    with zipfile.ZipFile(slip_zip, "w") as zf:
        zf.writestr("../evil.xml", "<evil/>")
    with pytest.raises(ValueError, match="traversal|path"):
        validate_zip_archive(slip_zip)

    # 2. Absolute path
    abs_zip = tmp_path / "abs.zip"
    with zipfile.ZipFile(abs_zip, "w") as zf:
        zf.writestr("/etc/passwd", "root:x:0:0")
    with pytest.raises(ValueError, match="path|absolute"):
        validate_zip_archive(abs_zip)

    # 3. High compression ratio (> 100:1)
    ratio_zip = tmp_path / "ratio.zip"
    with zipfile.ZipFile(ratio_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("zeros.txt", b"0" * (1024 * 1024))
    with pytest.raises(ValueError, match="ratio"):
        validate_zip_archive(ratio_zip)

    # 4. Too many entries (> 2000)
    many_zip = tmp_path / "many.zip"
    with zipfile.ZipFile(many_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        for i in range(2001):
            zf.writestr(f"f_{i}.txt", "a")
    with pytest.raises(ValueError, match="entries"):
        validate_zip_archive(many_zip)

    # 5. Uncompressed size > 150MB (simulated via small cap or ZipInfo metadata)
    big_zip = tmp_path / "big.zip"
    with zipfile.ZipFile(big_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        zf.writestr("a.txt", b"hello")
    with pytest.raises(ValueError, match="size|uncompressed"):
        validate_zip_archive(big_zip, max_uncompressed_bytes=4)

    # 6. XML external entity resolution disabled
    xxe_xml = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe "secret">]><root>&xxe;</root>'
    with pytest.raises(ValueError):
        parse_xml_safe(xxe_xml)


def test_pdf_parser_extracts_native_text_and_truncates_at_max_pages(tmp_path: Path) -> None:
    pdf_path = tmp_path / "lecture.pdf"
    doc = fitz.open()
    for page_num in range(1, 6):
        page = doc.new_page(width=595, height=842)
        page.insert_text(
            (72, 100),
            f"Page {page_num}: Detailed distributed systems notes covering consensus algorithms and Paxos.",
            fontsize=12,
        )
    doc.save(pdf_path)
    doc.close()

    settings = Settings(_env_file=None, env="dev")
    pipeline = IngestionPipeline(settings=settings, crop_uploader=MagicMock())
    progress_calls: list[tuple[int, int]] = []

    result = pipeline.process(
        file_path=pdf_path,
        source_type="pdf",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=3,
        max_words=15000,
        progress_cb=lambda p, t: progress_calls.append((p, t)),
    )

    assert result.totalPageCount == 5
    assert result.processedPageCount == 3
    assert result.truncated is True
    assert len(result.blocks) >= 3
    assert all(b.ocrEngine == "native-pdf" for b in result.blocks)
    assert all(1 <= b.pageNumber <= 3 for b in result.blocks)
    assert all(0.0 <= coord <= 1.0 for b in result.blocks for coord in b.bbox)
    assert progress_calls[-1] == (3, 5)


def test_pdf_parser_routes_scanned_page_to_visual_pipeline(tmp_path: Path) -> None:
    pdf_path = tmp_path / "scanned.pdf"
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)
    # Full-page image (>50% page area) and < 40 chars of native text
    page.insert_image(fitz.Rect(0, 0, 600, 800), stream=_make_png_bytes(600, 800))
    doc.save(pdf_path)
    doc.close()

    mock_visual = MagicMock()
    mock_visual.process_image.return_value = (
        [
            IngestionBlock(
                pageNumber=1,
                blockIndex=0,
                blockType="text",
                bbox=[0.1, 0.1, 0.9, 0.3],
                contentMarkdown="Scanned lecture notes",
                ocrEngine="paddleocr",
                confidence=0.94,
                croppedStoragePath=None,
            )
        ],
        None,
    )

    settings = Settings(_env_file=None, env="dev")
    pipeline = IngestionPipeline(settings=settings, visual_runner=mock_visual)
    result = pipeline.process(
        file_path=pdf_path,
        source_type="pdf",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=15000,
    )

    assert mock_visual.process_image.called
    assert len(result.blocks) == 1
    assert result.blocks[0].bbox == [0.1, 0.1, 0.9, 0.3]
    assert result.blocks[0].contentMarkdown == "Scanned lecture notes"


def test_docx_parser_enforces_word_limit_and_computes_page_proxy(tmp_path: Path) -> None:
    docx_path = tmp_path / "handout.docx"
    document = docx.Document()
    document.add_heading("Distributed Systems", level=1)
    # 1200 words across 12 paragraphs (100 words each)
    hundred_words = " ".join(["consensus"] * 100)
    for _ in range(12):
        document.add_paragraph(hundred_words)
    document.save(docx_path)

    settings = Settings(_env_file=None, env="dev")
    pipeline = IngestionPipeline(settings=settings, crop_uploader=MagicMock())
    result = pipeline.process(
        file_path=docx_path,
        source_type="docx",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=600,
    )

    assert result.truncated is True
    assert result.totalPageCount == 3  # ceil(1202 / 500) == 3
    assert result.processedPageCount == 2  # ceil(600 / 500) == 2
    assert len(result.blocks) >= 1
    assert result.blocks[0].ocrEngine == "native-docx"

    # Also check PPTX slide cap
    pptx_path = tmp_path / "deck.pptx"
    prs = pptx.Presentation()
    for i in range(4):
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = f"Slide {i + 1}"
        slide.placeholders[1].text = f"Body content for slide {i + 1}"
    prs.save(pptx_path)

    pptx_res = pipeline.process(
        file_path=pptx_path,
        source_type="pptx",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=2,
        max_words=15000,
    )
    assert pptx_res.totalPageCount == 4
    assert pptx_res.processedPageCount == 2
    assert pptx_res.truncated is True


def test_visual_pipeline_routes_printed_text_to_paddle_and_figure_to_gemini_with_crop(
    tmp_path: Path,
) -> None:
    img_path = tmp_path / "slide.png"
    img_path.write_bytes(_make_png_bytes(800, 600))

    uid = uuid4()
    mid = uuid4()

    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="title", bbox=[0.05, 0.05, 0.95, 0.15], confidence=0.96),
        DetectedRegion(block_type="figure", bbox=[0.10, 0.20, 0.90, 0.65], confidence=0.92),
        DetectedRegion(block_type="equation", bbox=[0.20, 0.70, 0.80, 0.85], confidence=0.90),
    ]

    mock_ocr = MagicMock()
    mock_ocr.read_text.return_value = ("# Lecture 4: Raft Consensus", 0.94)

    mock_gemini = MagicMock()
    mock_gemini.extract_single.return_value = "### Flowchart\n```mermaid\nflowchart LR\nA-->B\n```"
    mock_gemini.extract_batch.return_value = ["$$E = mc^2$$"]

    mock_uploader = MagicMock()
    mock_uploader.upload_png.side_effect = lambda key, data: key

    settings = Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30)
    pipeline = IngestionPipeline(
        settings=settings,
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=mock_uploader,
    )

    result = pipeline.process(
        file_path=img_path,
        source_type="image",
        user_id=uid,
        media_id=mid,
        max_pages=30,
        max_words=15000,
    )

    assert len(result.blocks) == 3
    title_block, figure_block, eq_block = result.blocks

    assert title_block.ocrEngine == "paddleocr"
    assert title_block.contentMarkdown == "# Lecture 4: Raft Consensus"
    assert title_block.croppedStoragePath is None

    assert figure_block.blockType == "figure"
    assert figure_block.ocrEngine == "gemini-vision"
    assert figure_block.croppedStoragePath == f"users/{uid}/crops/{mid}/1_1.png"
    assert mock_uploader.upload_png.called

    assert eq_block.blockType == "equation"
    assert eq_block.ocrEngine == "gemini-vision"
    assert "$$E = mc^2$$" in eq_block.contentMarkdown


def test_visual_pipeline_degrades_gracefully_on_vision_cap_and_429(tmp_path: Path) -> None:
    img_path = tmp_path / "two_figures.png"
    img_path.write_bytes(_make_png_bytes(800, 600))

    uid = uuid4()
    mid = uuid4()

    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="figure", bbox=[0.05, 0.05, 0.95, 0.45], confidence=0.95),
        DetectedRegion(block_type="figure", bbox=[0.05, 0.50, 0.95, 0.95], confidence=0.91),
    ]

    mock_ocr = MagicMock()
    mock_ocr.read_text.return_value = ("", 0.0)

    mock_gemini = MagicMock()
    mock_gemini.extract_single.side_effect = [
        "Diagram 1 description",
        VisionRateLimitError("429 rate limited"),
    ]

    mock_uploader = MagicMock()
    mock_uploader.upload_png.side_effect = lambda key, data: key

    # Cap of 1 call -> second figure exceeds cap (or hits 429) and degrades gracefully
    settings = Settings(_env_file=None, env="dev", max_vision_calls_per_doc=1)
    pipeline = IngestionPipeline(
        settings=settings,
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=mock_uploader,
    )

    result = pipeline.process(
        file_path=img_path,
        source_type="image",
        user_id=uid,
        media_id=mid,
        max_pages=30,
        max_words=15000,
    )

    assert len(result.blocks) == 2
    assert result.blocks[0].contentMarkdown == "Diagram 1 description"
    assert result.blocks[1].croppedStoragePath == f"users/{uid}/crops/{mid}/1_1.png"
    assert result.blocks[1].contentMarkdown == "[Visual diagram — AI description temporarily unavailable]"
    assert result.partialWarning is not None


def test_gemini_vision_client_uses_proxy_headers_and_retries_429() -> None:
    seen_headers: list[dict[str, str]] = []
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        seen_headers.append(dict(request.headers))
        if attempts["count"] == 1:
            return httpx.Response(429, headers={"Retry-After": "0"})
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": "[BLOCK_0]\n$$x^2$$\n[BLOCK_1]\n$$y^2$$"}]
                        }
                    }
                ]
            },
        )

    settings = Settings(
        _env_file=None,
        env="dev",
        gemini_api_base_url="https://proxy.example.com/v1beta",
        gemini_proxy_secret="proxy-secret-123",
        gemini_api_key="gem-key-xyz",
        ocr_model="gemini-3.1-flash-lite",
    )
    client = GeminiVisionClient(
        settings=settings,
        transport=httpx.MockTransport(handler),
        base_delay_seconds=0.0,
    )
    img = Image.new("RGB", (100, 50), (255, 255, 255))
    outputs = client.extract_batch([(img, "equation"), (img, "equation")])

    assert attempts["count"] == 2
    assert seen_headers[0].get("x-gemini-proxy-secret") == "proxy-secret-123"
    assert outputs == ["$$x^2$$", "$$y^2$$"]


def test_pdf_parser_routes_embedded_image_ge_120px_and_skips_small_icon(
    tmp_path: Path,
) -> None:
    pdf_path = tmp_path / "mixed.pdf"
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text(
        (72, 80),
        "Software Engineering Architecture Lecture Notes with sufficient native characters.",
        fontsize=12,
    )
    page.insert_image(fitz.Rect(72, 120, 272, 320), stream=_make_png_bytes(200, 200))
    page.insert_image(fitz.Rect(300, 120, 350, 170), stream=_make_png_bytes(50, 50))
    doc.save(pdf_path)
    doc.close()

    mock_visual = MagicMock()
    mock_visual.process_image.return_value = ([], None)

    pipeline = IngestionPipeline(settings=Settings(_env_file=None, env="dev"), visual_runner=mock_visual)
    result = pipeline.process(
        file_path=pdf_path,
        source_type="pdf",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=15000,
    )

    assert result.totalPageCount == 1
    assert mock_visual.process_image.call_count == 1
    called_image = mock_visual.process_image.call_args.kwargs["image"]
    assert called_image.size == (200, 200)


def test_visual_pipeline_falls_back_on_low_conf_paddle_and_zero_yolo_boxes(
    tmp_path: Path,
) -> None:
    img_path = tmp_path / "handwritten.png"
    img_path.write_bytes(_make_png_bytes(400, 300))

    # Case 1: Low-confidence PaddleOCR (< 0.85) triggers Gemini Vision fallback
    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="text", bbox=[0.1, 0.1, 0.9, 0.5], confidence=0.90),
    ]
    mock_ocr = MagicMock()
    mock_ocr.read_text.return_value = ("messy text", 0.62)
    mock_gemini = MagicMock()
    mock_gemini.extract_batch.return_value = ["Cleanly transcribed handwritten notes"]

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(),
    )
    res_low = pipeline.process(
        file_path=img_path,
        source_type="image",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=15000,
    )
    assert len(res_low.blocks) == 1
    assert res_low.blocks[0].ocrEngine == "gemini-vision"
    assert res_low.blocks[0].contentMarkdown == "Cleanly transcribed handwritten notes"

    # Case 2: 0 YOLO boxes routes full [0,0,1,1] image to Gemini Vision
    mock_layout.detect.return_value = []
    mock_gemini.extract_single.return_value = "Full whiteboard markdown"
    res_zero = pipeline.process(
        file_path=img_path,
        source_type="image",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=15000,
    )
    assert len(res_zero.blocks) == 1
    assert res_zero.blocks[0].bbox == [0.0, 0.0, 1.0, 1.0]
    assert res_zero.blocks[0].ocrEngine == "gemini-vision"
    assert res_zero.blocks[0].contentMarkdown == "Full whiteboard markdown"


def test_layout_detector_two_column_reading_order_and_pil_pixel_limit() -> None:
    from app.vision.layout_detector import sort_reading_order

    assert Image.MAX_IMAGE_PIXELS == 25_000_000

    title = DetectedRegion(block_type="title", bbox=[0.05, 0.05, 0.95, 0.12], confidence=0.99)
    right_top = DetectedRegion(block_type="text", bbox=[0.55, 0.20, 0.95, 0.40], confidence=0.95)
    left_top = DetectedRegion(block_type="text", bbox=[0.05, 0.22, 0.45, 0.42], confidence=0.95)
    left_bot = DetectedRegion(block_type="text", bbox=[0.05, 0.50, 0.45, 0.70], confidence=0.95)
    right_bot = DetectedRegion(block_type="text", bbox=[0.55, 0.48, 0.95, 0.68], confidence=0.95)

    ordered = sort_reading_order([right_top, left_bot, title, right_bot, left_top])
    assert ordered == [title, left_top, left_bot, right_top, right_bot]


def test_gemini_prompts_support_multilingual_scripts_and_empty_text() -> None:
    from app.vision.gemini_vision import PROMPTS

    assert "Japanese" in PROMPTS["default"]
    assert "Japanese" in PROMPTS["table"]
    assert "original language" in PROMPTS["default"]
    assert "original language" in PROMPTS["table"]
    assert "original language" in PROMPTS["figure"]
    assert "empty string" in PROMPTS["default"]
    assert "Vietnamese and English" not in PROMPTS["default"]
    assert "Vietnamese/English" not in PROMPTS["table"]


def test_visual_pipeline_routes_sparse_paddle_cjk_miss_to_gemini(tmp_path: Path) -> None:
    img_path = tmp_path / "japanese_slide.png"
    img_path.write_bytes(_make_png_bytes(800, 600))

    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="text", bbox=[0.05, 0.05, 0.95, 0.85], confidence=0.95),
    ]

    mock_ocr = MagicMock()
    # Simulates lang="vi" PaddleOCR catching only stray digits/Latin letters on a Japanese slide
    mock_ocr.read_text.return_value = ("2 S N", 0.92)

    mock_gemini = MagicMock()
    mock_gemini.extract_batch.return_value = ["文型2\nS は N じゃありません。"]

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(is_configured=False),
    )

    result = pipeline.process(
        file_path=img_path,
        source_type="image",
        user_id=uuid4(),
        media_id=uuid4(),
        max_pages=30,
        max_words=15000,
    )

    assert len(result.blocks) == 1
    assert result.blocks[0].ocrEngine == "gemini-vision"
    assert "文型2" in result.blocks[0].contentMarkdown
    mock_gemini.extract_batch.assert_called_once()


