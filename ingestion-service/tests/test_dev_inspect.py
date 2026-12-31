from __future__ import annotations

import io
import json
from uuid import UUID

import httpx
import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.config import Settings
from app.main import create_app
from app.models import IngestionBlock
from app.vision.gemini_vision import GeminiVisionClient, VisionApiError, capture_llm_calls


class _StubInspectPipeline:
    """Minimal stub implementing process_image and counting Vision invocations."""

    def __init__(self) -> None:
        self.calls: list[dict] = []

    @property
    def models_loaded(self) -> bool:
        return True

    def process(self, *args, **kwargs):  # pragma: no cover - unused in dev inspect tests
        raise NotImplementedError

    def process_image(
        self,
        image: Image.Image,
        user_id: UUID,
        media_id: UUID,
        page_number: int,
        start_block_index: int = 0,
        parent_bbox: list[float] | None = None,
        media_resolution: str | None = None,
    ) -> tuple[list[IngestionBlock], str | None]:
        self.calls.append(
            {
                "size": image.size,
                "page_number": page_number,
                "media_resolution": media_resolution,
            }
        )
        return (
            [
                IngestionBlock(
                    pageNumber=page_number,
                    blockIndex=start_block_index,
                    blockType="text",
                    bbox=[0.05, 0.1, 0.95, 0.4],
                    contentMarkdown="## Hello OCR\n\n$$E = mc^2$$",
                    ocrEngine="gemini-vision",
                    confidence=0.96,
                    croppedStoragePath=None,
                )
            ],
            None,
        )


def _make_sample_png_bytes(size: tuple[int, int] = (400, 300)) -> bytes:
    img = Image.new("RGB", size, color=(245, 245, 245))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 200, 120], fill=(20, 20, 20))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_dev_inspect_not_registered_in_prod() -> None:
    prod_settings = Settings(
        env="prod",
        ingestion_service_secret="test-secret",
        storage_allowed_hosts="example.com",
        enable_local_ocr=True,
        gemini_api_key="",
        gemini_proxy_secret="",
    )
    app = create_app(settings=prod_settings, pipeline=_StubInspectPipeline())
    client = TestClient(app)

    resp = client.post(
        "/v1/dev/inspect?fileName=sample.png",
        content=_make_sample_png_bytes(),
    )
    assert resp.status_code == 404


def test_dev_inspect_image_returns_original_preprocessed_metrics_and_blocks() -> None:
    dev_settings = Settings(env="dev", enable_local_ocr=False, ocr_model="gemini-3.1-flash-lite")
    stub = _StubInspectPipeline()
    app = create_app(settings=dev_settings, pipeline=stub)
    client = TestClient(app)

    payload = _make_sample_png_bytes(size=(500, 300))

    resp_on = client.post(
        "/v1/dev/inspect?fileName=lecture.png&maxDimension=1200&sharpenMode=on&mediaResolution=MEDIUM",
        content=payload,
    )
    assert resp_on.status_code == 200
    data_on = resp_on.json()
    assert data_on["fileName"] == "lecture.png"
    assert data_on["sourceType"] == "image"
    assert data_on["mediaResolution"] == "MEDIA_RESOLUTION_MEDIUM"
    assert data_on["sharpenMode"] == "on"
    assert data_on["maxDimension"] == 1200
    assert data_on["pages"][0]["mode"] == "vision"
    assert data_on["pages"][0]["originalDataUrl"].startswith("data:image/jpeg;base64,")
    assert data_on["pages"][0]["preprocessedDataUrl"].startswith("data:image/jpeg;base64,")
    assert data_on["pages"][0]["metrics"]["sharpened"] is True
    assert data_on["pages"][0]["metrics"]["width"] == 500
    assert data_on["pages"][0]["metrics"]["height"] == 300
    assert len(data_on["blocks"]) == 1
    assert "E = mc^2" in data_on["fullMarkdown"]
    assert stub.calls[-1]["media_resolution"] == "MEDIA_RESOLUTION_MEDIUM"
    assert "llmUsage" in data_on
    assert data_on["llmUsage"]["called"] is False
    assert data_on["llmUsage"]["totalTokens"] == 0
    assert len(data_on["trace"]) == 4

    resp_off = client.post(
        "/v1/dev/inspect?fileName=lecture.png&maxDimension=1200&sharpenMode=off&mediaResolution=LOW",
        content=payload,
    )
    assert resp_off.status_code == 200
    data_off = resp_off.json()
    assert data_off["pages"][0]["metrics"]["sharpened"] is False
    assert data_off["mediaResolution"] == "MEDIA_RESOLUTION_LOW"


def test_dev_inspect_native_pdf_returns_native_mode_zero_vision_calls() -> None:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        "Give Me Pic native digital PDF text block for zero-token OCR verification in unit test.",
    )
    pdf_bytes = doc.tobytes()
    doc.close()

    dev_settings = Settings(env="dev", enable_local_ocr=False)
    stub = _StubInspectPipeline()
    app = create_app(settings=dev_settings, pipeline=stub)
    client = TestClient(app)

    resp = client.post(
        "/v1/dev/inspect?fileName=slides.pdf",
        content=pdf_bytes,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["sourceType"] == "pdf"
    assert data["totalPages"] == 1
    assert data["pages"][0]["mode"] == "native-pdf"
    assert data["pages"][0]["originalDataUrl"].startswith("data:image/jpeg;base64,")
    assert data["pages"][0]["preprocessedDataUrl"] is None
    assert "zero-token OCR verification" in data["fullMarkdown"]
    assert len(stub.calls) == 0
    assert data["llmUsage"]["called"] is False
    assert data["llmUsage"]["totalTokens"] == 0
    assert any(step["step"] == "Trích xuất Vision LLM" and step["status"] == "skipped" for step in data["trace"])


def test_gemini_vision_capture_llm_calls_records_usage_and_errors() -> None:
    def _handler_ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": "Xin chào"}]}}],
                "usageMetadata": {
                    "promptTokenCount": 312,
                    "candidatesTokenCount": 48,
                    "thoughtsTokenCount": 12,
                    "totalTokenCount": 372,
                },
            },
        )

    def _handler_bad_key(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={"error": {"message": "API key not valid. Please pass a valid API key."}},
        )

    settings = Settings(env="dev", gemini_api_key="test-key", ocr_model="gemini-3.1-flash-lite")
    img = Image.new("RGB", (64, 64), (255, 255, 255))

    ok_client = GeminiVisionClient(settings, transport=httpx.MockTransport(_handler_ok), max_retries=1)
    err_client = GeminiVisionClient(settings, transport=httpx.MockTransport(_handler_bad_key), max_retries=1)

    with capture_llm_calls() as records:
        text = ok_client.extract_single(img, "default", media_resolution="MEDIA_RESOLUTION_HIGH")
        assert text == "Xin chào"
        with pytest.raises(VisionApiError, match="API key not valid"):
            err_client.extract_single(img, "default", media_resolution="MEDIA_RESOLUTION_HIGH")

    assert len(records) == 2
    assert records[0].status == "ok"
    assert records[0].http_status == 200
    assert records[0].prompt_tokens == 312
    assert records[0].candidates_tokens == 48
    assert records[0].thoughts_tokens == 12
    assert records[0].total_tokens == 372
    assert records[0].image_count == 1
    assert records[1].status == "error"
    assert records[1].http_status == 400
    assert records[1].error and "API key not valid" in records[1].error

