from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import httpx
import numpy as np
from PIL import Image

from app.config import Settings
from app.parsers.pdf_parser import _has_corrupted_font_encoding
from app.vision.gemini_vision import GeminiVisionClient
from app.vision.layout_detector import DetectedRegion, DocLayoutDetector
from app.vision.ocr_reader import PaddleOcrReader
from app.vision.pipeline import IngestionPipeline, _crop_region, _filter_noise_regions
from app.vision.preprocessor import open_and_preprocess_path, preprocess_image


def test_exif_orientation_transposed_before_rgb(tmp_path: Path):
    # Create a 200x100 landscape JPEG with EXIF Orientation=6 (rotate 90 deg CW -> 100x200 portrait)
    src = Image.new("RGB", (200, 100), (240, 240, 240))
    exif = src.getexif()
    exif[274] = 6
    jpg_path = tmp_path / "rotated.jpg"
    src.save(jpg_path, format="JPEG", exif=exif)

    out, metrics = open_and_preprocess_path(jpg_path)
    assert metrics.exif_rotated is True
    assert out.size == (100, 200)


def test_transparent_png_composites_onto_white_background():
    rgba = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    out, _ = preprocess_image(rgba)
    assert out.mode == "RGB"
    assert out.getpixel((32, 32)) == (255, 255, 255)


def test_oversized_image_capped_and_tiny_image_safe():
    big = Image.new("RGB", (3000, 2000), (200, 200, 200))
    out_big, metrics_big = preprocess_image(big)
    assert max(out_big.size) == 1600
    assert np.isfinite(metrics_big.blur_score)

    tiny = Image.new("RGB", (2, 2), (100, 100, 100))
    out_tiny, metrics_tiny = preprocess_image(tiny)
    assert out_tiny.size == (2, 2)
    assert metrics_tiny.blur_score == 0.0


def test_pdf_corrupted_font_detection():
    assert _has_corrupted_font_encoding("Plain Vietnamese tiếng Việt 日本語 English text.") is False
    assert _has_corrupted_font_encoding("Short \ufffd\ufffd") is False
    assert _has_corrupted_font_encoding("\ufffd" * 5 + "a" * 40) is True
    assert _has_corrupted_font_encoding("\ue001" * 5 + "b" * 40) is True
    assert _has_corrupted_font_encoding("word (cid:12) (cid:13) (cid:14) trailing text") is True


def test_gemini_vision_prompt_before_image_and_media_resolution():
    captured_body: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal captured_body
        captured_body = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": "Extracted"}]}}]},
        )

    settings = Settings(_env_file=None, ENV="dev", GEMINI_API_KEY="test-key")
    client = GeminiVisionClient(settings=settings, transport=httpx.MockTransport(handler))

    img = Image.new("RGB", (200, 100), (255, 255, 255))
    text = client.extract_single(img, "default", media_resolution="MEDIA_RESOLUTION_HIGH")
    assert text == "Extracted"

    parts = captured_body["contents"][0]["parts"]
    assert "text" in parts[0]
    assert "inlineData" in parts[1]
    assert captured_body["generationConfig"]["mediaResolution"] == "MEDIA_RESOLUTION_HIGH"
    assert "temperature" not in captured_body["generationConfig"]


def test_paddle_ocr_reader_handles_paddleocr_v3_value_error(monkeypatch):
    calls: list[dict] = []

    class _FakePaddleV3:
        def __init__(self, **kwargs):
            calls.append(kwargs)
            if "show_log" in kwargs:
                raise ValueError("Unknown argument: show_log")

        def predict(self, arr):
            return [{"rec_texts": ["Topic: Digital technology"], "rec_scores": [0.97]}]

    import sys

    monkeypatch.setitem(sys.modules, "paddleocr", SimpleNamespace(PaddleOCR=_FakePaddleV3))
    reader = PaddleOcrReader(lang="vi")
    text, conf = reader.read_text(Image.new("RGB", (200, 60), (255, 255, 255)))

    assert calls[0] == {
        "lang": "vi",
        "enable_mkldnn": False,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
    }
    assert text == "Topic: Digital technology"
    assert abs(conf - 0.97) < 1e-6


def test_crop_region_applies_padding_and_clamps_to_bounds():
    img = Image.new("RGB", (200, 100), (255, 255, 255))
    mid = _crop_region(img, [0.25, 0.25, 0.75, 0.75], pad_px=8)
    assert mid.size == (116, 66)  # (50..150)+/-8 = 116, (25..75)+/-8 = 66

    edge = _crop_region(img, [0.0, 0.0, 1.0, 1.0], pad_px=8)
    assert edge.size == (200, 100)


def test_layout_detector_deduplicates_cross_class_overlapping_boxes():
    detector = DocLayoutDetector(model_path="", conf_threshold=0.35, iou_threshold=0.45)
    preds = np.array(
        [
            [
                [100.0, 100.0, 500.0, 200.0, 0.91, 0.0],  # title
                [102.0, 101.0, 498.0, 199.0, 0.78, 1.0],  # overlapping text
            ]
        ],
        dtype=np.float32,
    )
    regions = detector._parse_predictions(
        preds=preds,
        orig_w=1024,
        orig_h=1024,
        scale=1.0,
        pad_x=0,
        pad_y=0,
    )
    assert len(regions) == 1
    assert regions[0].block_type == "title"
    assert abs(regions[0].confidence - 0.91) < 1e-6


def test_filter_noise_regions_drops_taskbar_captions_around_large_figure():
    noisy = [
        DetectedRegion(block_type="figure", bbox=[0.20, 0.20, 0.80, 0.80], confidence=0.95),  # area 0.36
        DetectedRegion(block_type="caption", bbox=[0.30, 0.83, 0.70, 0.86], confidence=0.52),  # toolbar strip
        DetectedRegion(block_type="caption", bbox=[0.25, 0.89, 0.75, 0.93], confidence=0.49),  # taskbar strip
    ]
    filtered = _filter_noise_regions(noisy)
    assert len(filtered) == 1
    assert filtered[0].block_type == "figure"

    normal = [
        DetectedRegion(block_type="title", bbox=[0.05, 0.05, 0.95, 0.15], confidence=0.96),
        DetectedRegion(block_type="figure", bbox=[0.10, 0.20, 0.90, 0.65], confidence=0.92),
        DetectedRegion(block_type="equation", bbox=[0.20, 0.70, 0.80, 0.85], confidence=0.90),
    ]
    assert len(_filter_noise_regions(normal)) == 3


def test_pipeline_skips_empty_fallback_blocks_instead_of_emitting_placeholder():
    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="caption", bbox=[0.1, 0.5, 0.9, 0.9], confidence=0.60),
    ]
    mock_ocr = MagicMock()
    mock_ocr.read_text.return_value = ("", 0.0)
    mock_gemini = MagicMock()
    mock_gemini.extract_batch.return_value = [""]

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(),
    )
    blocks, _ = pipeline.process_image(
        image=Image.new("RGB", (400, 300), (255, 255, 255)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
    )
    assert blocks == []


def test_pipeline_falls_back_to_full_image_when_yolo_coverage_too_low():
    mock_layout = MagicMock()
    # Single small table box (area = 0.35 * 0.20 = 0.07 < 0.15)
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="table", bbox=[0.30, 0.40, 0.65, 0.60], confidence=0.88),
    ]
    mock_ocr = MagicMock()
    mock_gemini = MagicMock()
    mock_gemini.extract_single.return_value = "ANOVA table + Estimate sigma^2 + choices a/b/c/d"

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(),
    )
    blocks, warning = pipeline.process_image(
        image=Image.new("RGB", (800, 600), (255, 255, 255)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
    )

    assert warning is None
    assert mock_gemini.extract_single.call_count == 1
    assert mock_gemini.extract_batch.call_count == 0
    assert len(blocks) == 1
    assert blocks[0].bbox == [0.0, 0.0, 1.0, 1.0]
    assert "Estimate sigma^2" in blocks[0].contentMarkdown


def test_pipeline_falls_back_to_full_image_when_yolo_fragments_three_plus_figures():
    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="figure", bbox=[0.1, 0.05, 0.9, 0.20], confidence=0.70),
        DetectedRegion(block_type="figure", bbox=[0.1, 0.25, 0.9, 0.42], confidence=0.68),
        DetectedRegion(block_type="figure", bbox=[0.1, 0.48, 0.9, 0.68], confidence=0.66),
        DetectedRegion(block_type="figure", bbox=[0.1, 0.72, 0.9, 0.92], confidence=0.64),
    ]
    mock_ocr = MagicMock()
    mock_gemini = MagicMock()
    mock_gemini.extract_single.return_value = "Bài 1\nわたし: ngôi thứ nhất\nS は N です。"

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(),
    )
    blocks, warning = pipeline.process_image(
        image=Image.new("RGB", (800, 1000), (255, 255, 255)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
    )

    assert warning is None
    assert mock_gemini.extract_single.call_count == 1
    assert mock_gemini.extract_single.call_args.args[1] == "default"
    assert mock_gemini.extract_batch.call_count == 0
    assert len(blocks) == 1
    assert blocks[0].bbox == [0.0, 0.0, 1.0, 1.0]
    assert "Bài 1" in blocks[0].contentMarkdown


def test_pipeline_drops_non_educational_figure_returning_empty_string():
    from app.vision.gemini_vision import PROMPTS

    assert "empty string" in PROMPTS["figure"]

    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="figure", bbox=[0.05, 0.05, 0.95, 0.95], confidence=0.80),
    ]
    mock_gemini = MagicMock()
    mock_gemini.extract_single.return_value = "   "

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=MagicMock(),
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(is_configured=False),
    )
    blocks, warning = pipeline.process_image(
        image=Image.new("RGB", (600, 800), (200, 200, 200)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
    )

    assert warning is None
    assert blocks == []


def test_gemini_vision_empty_parts_returns_empty_string_instead_of_error():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"role": "model"}, "finishReason": "STOP"}],
                "usageMetadata": {"promptTokenCount": 675, "totalTokenCount": 675},
            },
        )

    settings = Settings(_env_file=None, ENV="dev", GEMINI_API_KEY="test-key")
    client = GeminiVisionClient(settings=settings, transport=httpx.MockTransport(handler))
    out = client.extract_single(Image.new("RGB", (100, 100), (255, 255, 255)), "figure")
    assert out == ""


def test_pipeline_single_table_sends_full_uncropped_image_to_vision():
    mock_layout = MagicMock()
    # YOLO clipped top 20% of the table/page
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="table", bbox=[0.0, 0.2, 1.0, 1.0], confidence=0.90),
    ]
    mock_gemini = MagicMock()
    mock_gemini.extract_batch.return_value = ["| Phân phối | Ký hiệu |"]

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=MagicMock(),
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(is_configured=False),
    )
    blocks, warning = pipeline.process_image(
        image=Image.new("RGB", (800, 1000), (255, 255, 255)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
    )

    assert warning is None
    mock_gemini.extract_batch.assert_called_once()
    sent_items = mock_gemini.extract_batch.call_args.args[0]
    assert sent_items[0][0].size == (800, 1000)
    assert sent_items[0][1] == "table"
    assert len(blocks) == 1
    assert blocks[0].bbox == [0.0, 0.0, 1.0, 1.0]


def test_pipeline_collapses_all_pending_crops_into_single_full_image_call():
    mock_layout = MagicMock()
    mock_layout.detect.return_value = [
        DetectedRegion(block_type="title", bbox=[0.1, 0.05, 0.9, 0.15], confidence=0.95),
        DetectedRegion(block_type="text", bbox=[0.1, 0.18, 0.9, 0.30], confidence=0.92),
        DetectedRegion(block_type="text", bbox=[0.1, 0.32, 0.9, 0.44], confidence=0.91),
        DetectedRegion(block_type="text", bbox=[0.1, 0.46, 0.9, 0.58], confidence=0.90),
        DetectedRegion(block_type="text", bbox=[0.1, 0.60, 0.9, 0.72], confidence=0.89),
        DetectedRegion(block_type="text", bbox=[0.1, 0.74, 0.9, 0.88], confidence=0.88),
    ]

    mock_ocr = MagicMock()
    mock_ocr.read_text.return_value = ("", 0.0)

    mock_gemini = MagicMock()
    mock_gemini.extract_single.return_value = "# Combined full-page markdown"

    pipeline = IngestionPipeline(
        settings=Settings(_env_file=None, env="dev", max_vision_calls_per_doc=30),
        layout_detector=mock_layout,
        ocr_reader=mock_ocr,
        gemini_client=mock_gemini,
        crop_uploader=MagicMock(),
    )

    blocks, warning = pipeline.process_image(
        image=Image.new("RGB", (800, 600), (255, 255, 255)),
        user_id=uuid4(),
        media_id=uuid4(),
        page_number=1,
        media_resolution="MEDIA_RESOLUTION_MEDIUM",
    )

    assert warning is None
    assert mock_gemini.extract_single.call_count == 1
    assert mock_gemini.extract_batch.call_count == 0
    assert len(blocks) == 1
    assert blocks[0].bbox == [0.0, 0.0, 1.0, 1.0]
    assert blocks[0].ocrEngine == "gemini-vision"
    assert blocks[0].contentMarkdown == "# Combined full-page markdown"

