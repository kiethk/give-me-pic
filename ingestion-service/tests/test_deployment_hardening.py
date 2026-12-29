from __future__ import annotations

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from app.config import Settings
from app.main import _LazyPipeline, create_app
from app.vision.gemini_vision import VisionApiError
from app.vision.layout_detector import DetectedRegion
from app.vision.pipeline import IngestionPipeline


class _FakeDetector:
    is_loaded = True

    def __init__(self, regions: list[DetectedRegion]) -> None:
        self._regions = regions

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        return self._regions


class _FakeGemini:
    is_configured = True

    def __init__(self, fail: bool = False) -> None:
        self._fail = fail
        self.batch_calls = 0
        self.single_calls = 0

    def extract_batch(self, items):
        self.batch_calls += 1
        if self._fail:
            raise VisionApiError("quota")
        return ["Gemini text" for _ in items]

    def extract_single(self, image: Image.Image, block_type: str) -> str:
        self.single_calls += 1
        if self._fail:
            raise VisionApiError("quota")
        return "Gemini full text"


class _FakeUploader:
    is_configured = False

    def upload_png(self, key: str, data: bytes) -> str:
        return key


def test_enable_local_ocr_false_routes_text_and_fallback_without_paddle():
    settings = Settings(
        _env_file=None,
        ENV="dev",
        ENABLE_LOCAL_OCR=False,
        GEMINI_API_KEY="test-key",
    )
    gemini = _FakeGemini(fail=False)
    pipe = IngestionPipeline(
        settings=settings,
        layout_detector=_FakeDetector([DetectedRegion(block_type="text", bbox=[0.1, 0.1, 0.9, 0.5], confidence=0.9)]),
        gemini_client=gemini,
        crop_uploader=_FakeUploader(),
    )
    assert pipe._ocr_reader is None

    img = Image.new("RGB", (400, 300), "white")
    blocks, warning = pipe.process_image(img, uuid4(), uuid4(), 1)
    assert warning is None
    assert len(blocks) == 1
    assert blocks[0].ocrEngine == "gemini-vision"
    assert gemini.batch_calls == 1

    # Degrades gracefully without AttributeError or misleading local OCR message
    failing_gemini = _FakeGemini(fail=True)
    failing_pipe = IngestionPipeline(
        settings=settings,
        layout_detector=_FakeDetector([]),
        gemini_client=failing_gemini,
        crop_uploader=_FakeUploader(),
    )
    blocks_fail, warn_fail = failing_pipe.process_image(img, uuid4(), uuid4(), 1)
    assert blocks_fail == []
    assert warn_fail is not None
    assert "local OCR" not in warn_fail


def test_prod_config_fail_closed_validation():
    # Missing allowed hosts
    with pytest.raises(ValidationError, match="STORAGE_ALLOWED_HOSTS"):
        Settings(
            _env_file=None,
            ENV="prod",
            INGESTION_SERVICE_SECRET="s3cr3t",
            GEMINI_API_KEY="key",
        )

    # Scheme typo inside STORAGE_ALLOWED_HOSTS
    with pytest.raises(ValidationError, match="not URLs"):
        Settings(
            _env_file=None,
            ENV="prod",
            INGESTION_SERVICE_SECRET="s3cr3t",
            STORAGE_ALLOWED_HOSTS="https://proj.storage.supabase.co",
            GEMINI_API_KEY="key",
        )

    # Dead visual pipeline (no local OCR AND no Gemini key/proxy)
    with pytest.raises(ValidationError, match="GEMINI_API_KEY"):
        Settings(
            _env_file=None,
            ENV="prod",
            INGESTION_SERVICE_SECRET="s3cr3t",
            STORAGE_ENDPOINT="https://proj.storage.supabase.co/storage/v1/s3",
            ENABLE_LOCAL_OCR=False,
            GEMINI_API_KEY="",
            GEMINI_PROXY_SECRET="",
        )

    # Valid slim prod config passes
    valid = Settings(
        _env_file=None,
        ENV="prod",
        INGESTION_SERVICE_SECRET="s3cr3t",
        STORAGE_PUBLIC_ENDPOINT="https://proj.storage.supabase.co/storage/v1/s3",
        ENABLE_LOCAL_OCR=False,
        GEMINI_API_KEY="key",
    )
    assert "proj.storage.supabase.co" in valid.allowed_hosts_set


def test_request_id_middleware_and_lazy_health_probe():
    settings = Settings(_env_file=None, ENV="dev", GEMINI_API_KEY="configured-key")
    lazy = _LazyPipeline(settings)
    app = create_app(settings=settings, pipeline=lazy)
    client = TestClient(app)

    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "modelsLoaded": True}
    # Crucial: /health MUST NOT eagerly instantiate the heavy ML pipeline
    assert lazy._instance is None
    assert len(resp.headers["X-Request-Id"]) >= 8

    resp_echo = client.get("/health", headers={"X-Request-Id": "trace-abc_123"})
    assert resp_echo.headers["X-Request-Id"] == "trace-abc_123"

    # Rejects trailing newline (re.fullmatch guard)
    resp_nl = client.get("/health", headers={"X-Request-Id": "trace-1\n"})
    assert resp_nl.headers["X-Request-Id"] != "trace-1\n"
