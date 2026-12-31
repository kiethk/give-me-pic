from __future__ import annotations

import base64
import io
import logging
import re
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

import httpx
from PIL import Image

from app.config import Settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class LlmCallRecord:
    model: str
    status: str  # "ok" | "error" | "rate_limited"
    http_status: int | None
    latency_ms: int
    media_resolution: str | None
    image_count: int
    prompt_tokens: int = 0
    candidates_tokens: int = 0
    thoughts_tokens: int = 0
    total_tokens: int = 0
    error: str | None = None


_LLM_TRACE_LOCAL = threading.local()


@contextmanager
def capture_llm_calls() -> Iterator[list[LlmCallRecord]]:
    """Collect per-call Gemini Vision telemetry on the current thread (dev/diagnostics)."""
    records: list[LlmCallRecord] = []
    previous = getattr(_LLM_TRACE_LOCAL, "records", None)
    _LLM_TRACE_LOCAL.records = records
    try:
        yield records
    finally:
        _LLM_TRACE_LOCAL.records = previous


def _record_llm_call(record: LlmCallRecord) -> None:
    bucket: list[LlmCallRecord] | None = getattr(_LLM_TRACE_LOCAL, "records", None)
    if bucket is not None:
        bucket.append(record)

MAX_IMAGE_DIMENSION_PX = 1600
MAX_BATCH_SIZE = 4

PROMPTS: dict[str, str] = {
    "equation": (
        "Transcribe the mathematical equation(s) in this image into valid LaTeX "
        "wrapped in $$...$$ for display math or $...$ for inline math. "
        "Return only the LaTeX Markdown without commentary."
    ),
    "table": (
        "Extract this table accurately as clean GitHub-flavored Markdown preserving "
        "all columns, headers, and text in its original language and script "
        "(including Vietnamese, English, Japanese, Korean, Chinese, and other scripts). "
        "Do not translate. Return only the Markdown table, or an empty string if no readable text is present."
    ),
    "figure": (
        "Analyze this educational diagram, chart, flowchart, or mind map. "
        "Preserve all labels and text in their original language and script without omitting non-Latin text. "
        "If it is a flowchart or mind map, provide a concise title and convert its structure "
        "into clean Mermaid (```mermaid) or hierarchical Markdown plus key takeaways. "
        "If it is a chart or graph, extract axes, units, data values, and key trends. "
        "Ignore surrounding OS taskbars, window menus, toolbars, keyboards, and background clutter outside the main study content. "
        "If the image is NOT an educational diagram, chart, flowchart, mind map, or study visual "
        "(for example, a casual photo, pet, selfie, or scenery), return an empty string with no explanation or commentary."
    ),
    "default": (
        "Extract all text in its original language and script (including Vietnamese, English, "
        "Japanese, Korean, Chinese, and any other script) and any equations from this study image "
        "as clean Markdown. Preserve headings, lists, and LaTeX equations ($...$). "
        "Do not translate, omit non-Latin text, or include conversational commentary. "
        "Ignore surrounding OS taskbars, window menus, toolbars, keyboards, and background clutter outside the main study content. "
        "If the image contains no readable text, return an empty string."
    ),
}


class VisionRateLimitError(RuntimeError):
    """Raised when Gemini API returns 429 after exhausting retries."""


class VisionApiError(RuntimeError):
    """Raised on non-retryable Gemini API failures."""


def _encode_image_jpeg_b64(image: Image.Image) -> str:
    img = image.convert("RGB")
    w, h = img.size
    longest = max(w, h)
    if longest > MAX_IMAGE_DIMENSION_PX:
        scale = MAX_IMAGE_DIMENSION_PX / float(longest)
        img = img.resize(
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            Image.Resampling.LANCZOS,
        )
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _extract_candidate_text(payload: dict) -> str:
    candidates = payload.get("candidates") or []
    if not candidates:
        raise VisionApiError("Gemini Vision returned no candidates")
    content = candidates[0].get("content") or {}
    parts = content.get("parts") or []
    if not parts:
        # Gemini returns 0 output tokens / empty parts when instructed to emit an empty string
        return ""
    text_parts = [p["text"] for p in parts if isinstance(p, dict) and isinstance(p.get("text"), str)]
    if not text_parts:
        raise VisionApiError("Gemini Vision candidate missing text")
    return "\n".join(text_parts).strip()


def _parse_batch_response(raw_text: str, count: int) -> list[str]:
    if count == 1:
        return [raw_text.strip()]

    pattern = re.compile(r"\[BLOCK_(\d+)\]\s*(.*?)(?=\[BLOCK_\d+\]|\Z)", re.DOTALL)
    matches = {int(idx): body.strip() for idx, body in pattern.findall(raw_text)}
    if len(matches) == count:
        return [matches[i] for i in range(count)]

    # Fallback: fill matched blocks and default any missing slots to raw split or empty
    return [matches.get(i, raw_text.strip() if i == 0 else "") for i in range(count)]


class GeminiVisionClient:
    """Gemini Vision multimodal client supporting proxy headers, batching, and 429 backoff."""

    def __init__(
        self,
        settings: Settings,
        transport: httpx.BaseTransport | None = None,
        max_retries: int = 3,
        base_delay_seconds: float = 1.0,
    ) -> None:
        self._base_url = (
            settings.gemini_api_base_url.strip().rstrip("/")
            or "https://generativelanguage.googleapis.com/v1beta"
        )
        self._api_key = settings.gemini_api_key.strip()
        self._proxy_secret = settings.gemini_proxy_secret.strip()
        self._model = settings.ocr_model.strip() or "gemini-3.1-flash-lite"
        self._transport = transport
        self._max_retries = max_retries
        self._base_delay_seconds = base_delay_seconds

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key or self._proxy_secret)

    def extract_single(
        self,
        image: Image.Image,
        block_type: str,
        media_resolution: str | None = None,
    ) -> str:
        prompt = PROMPTS.get(block_type, PROMPTS["default"])
        parts = [
            {"text": prompt},
            {
                "inlineData": {
                    "mimeType": "image/jpeg",
                    "data": _encode_image_jpeg_b64(image),
                }
            },
        ]
        return self._generate_with_retry(parts, media_resolution=media_resolution)

    def extract_batch(
        self,
        items: list[tuple[Image.Image, str]],
        media_resolution: str | None = None,
    ) -> list[str]:
        if not items:
            return []
        if len(items) == 1:
            return [
                self.extract_single(
                    items[0][0],
                    items[0][1],
                    media_resolution=media_resolution,
                )
            ]
        if len(items) > MAX_BATCH_SIZE:
            results: list[str] = []
            for start in range(0, len(items), MAX_BATCH_SIZE):
                results.extend(
                    self.extract_batch(
                        items[start : start + MAX_BATCH_SIZE],
                        media_resolution=media_resolution,
                    )
                )
            return results

        image_parts: list[dict] = []
        instructions: list[str] = [
            f"You are given {len(items)} cropped study regions. "
            "Extract each region accurately and return your response strictly using "
            "markers [BLOCK_0], [BLOCK_1], etc. in order, with no extra commentary."
        ]
        for idx, (img, btype) in enumerate(items):
            image_parts.append(
                {
                    "inlineData": {
                        "mimeType": "image/jpeg",
                        "data": _encode_image_jpeg_b64(img),
                    }
                }
            )
            rule = PROMPTS.get(btype, PROMPTS["default"])
            instructions.append(f"[BLOCK_{idx}] ({btype}): {rule}")

        parts: list[dict] = [{"text": "\n".join(instructions)}, *image_parts]
        raw = self._generate_with_retry(parts, media_resolution=media_resolution)
        return _parse_batch_response(raw, len(items))

    def _generate_with_retry(
        self,
        parts: list[dict],
        media_resolution: str | None = None,
    ) -> str:
        t0 = time.perf_counter()
        image_count = sum(1 for part in parts if "inlineData" in part)

        def _elapsed_ms() -> int:
            return int(round((time.perf_counter() - t0) * 1000))

        if not self.is_configured:
            msg = "GEMINI_API_KEY is not configured"
            _record_llm_call(
                LlmCallRecord(
                    model=self._model,
                    status="error",
                    http_status=None,
                    latency_ms=_elapsed_ms(),
                    media_resolution=media_resolution,
                    image_count=image_count,
                    error=msg,
                )
            )
            raise VisionApiError(msg)

        url = f"{self._base_url}/models/{self._model}:generateContent"
        params = {"key": self._api_key} if self._api_key else {}
        headers = {"Content-Type": "application/json"}
        if self._proxy_secret:
            headers["X-Gemini-Proxy-Secret"] = self._proxy_secret
            headers["X-Proxy-Secret"] = self._proxy_secret

        body: dict = {"contents": [{"role": "user", "parts": parts}]}
        if media_resolution:
            # Keep Gemini 3 temperature at default 1.0 (0.0 causes repetition loops)
            body["generationConfig"] = {"mediaResolution": media_resolution}

        with httpx.Client(timeout=httpx.Timeout(60.0), transport=self._transport) as client:
            for attempt in range(self._max_retries):
                try:
                    resp = client.post(url, params=params, headers=headers, json=body)
                except httpx.TimeoutException as exc:
                    if attempt == self._max_retries - 1:
                        msg = "Gemini Vision request timed out"
                        _record_llm_call(
                            LlmCallRecord(
                                model=self._model,
                                status="error",
                                http_status=None,
                                latency_ms=_elapsed_ms(),
                                media_resolution=media_resolution,
                                image_count=image_count,
                                error=msg,
                            )
                        )
                        raise VisionApiError(msg) from exc
                    time.sleep(self._base_delay_seconds * (2**attempt))
                    continue

                if resp.status_code == 429:
                    if attempt == self._max_retries - 1:
                        msg = "Gemini Vision returned 429 rate limit"
                        _record_llm_call(
                            LlmCallRecord(
                                model=self._model,
                                status="rate_limited",
                                http_status=429,
                                latency_ms=_elapsed_ms(),
                                media_resolution=media_resolution,
                                image_count=image_count,
                                error=msg,
                            )
                        )
                        raise VisionRateLimitError(msg)
                    retry_after = resp.headers.get("Retry-After")
                    delay = self._base_delay_seconds * (2**attempt)
                    if retry_after is not None:
                        try:
                            delay = max(0.0, float(retry_after.strip()))
                        except ValueError:
                            pass
                    time.sleep(delay)
                    continue

                if resp.status_code >= 500:
                    if attempt == self._max_retries - 1:
                        msg = f"Gemini Vision server error {resp.status_code}"
                        _record_llm_call(
                            LlmCallRecord(
                                model=self._model,
                                status="error",
                                http_status=resp.status_code,
                                latency_ms=_elapsed_ms(),
                                media_resolution=media_resolution,
                                image_count=image_count,
                                error=msg,
                            )
                        )
                        raise VisionApiError(msg)
                    time.sleep(self._base_delay_seconds * (2**attempt))
                    continue

                if resp.status_code >= 400:
                    detail = ""
                    try:
                        err_obj = resp.json().get("error") or {}
                        err_msg = str(err_obj.get("message") or "").strip()
                        if err_msg:
                            detail = f": {err_msg[:120]}"
                    except Exception:
                        pass
                    msg = f"Gemini Vision client error {resp.status_code}{detail}"
                    _record_llm_call(
                        LlmCallRecord(
                            model=self._model,
                            status="error",
                            http_status=resp.status_code,
                            latency_ms=_elapsed_ms(),
                            media_resolution=media_resolution,
                            image_count=image_count,
                            error=msg,
                        )
                    )
                    raise VisionApiError(msg)

                payload = resp.json()
                usage = payload.get("usageMetadata") or {}
                prompt_tokens = int(usage.get("promptTokenCount") or 0)
                candidates_tokens = int(usage.get("candidatesTokenCount") or 0)
                thoughts_tokens = int(usage.get("thoughtsTokenCount") or 0)
                total_tokens = int(
                    usage.get("totalTokenCount")
                    or (prompt_tokens + candidates_tokens + thoughts_tokens)
                )
                try:
                    text = _extract_candidate_text(payload)
                except VisionApiError as exc:
                    _record_llm_call(
                        LlmCallRecord(
                            model=self._model,
                            status="error",
                            http_status=resp.status_code,
                            latency_ms=_elapsed_ms(),
                            media_resolution=media_resolution,
                            image_count=image_count,
                            prompt_tokens=prompt_tokens,
                            candidates_tokens=candidates_tokens,
                            thoughts_tokens=thoughts_tokens,
                            total_tokens=total_tokens,
                            error=str(exc),
                        )
                    )
                    raise

                _record_llm_call(
                    LlmCallRecord(
                        model=self._model,
                        status="ok",
                        http_status=resp.status_code,
                        latency_ms=_elapsed_ms(),
                        media_resolution=media_resolution,
                        image_count=image_count,
                        prompt_tokens=prompt_tokens,
                        candidates_tokens=candidates_tokens,
                        thoughts_tokens=thoughts_tokens,
                        total_tokens=total_tokens,
                    )
                )
                return text

        raise VisionRateLimitError("Gemini Vision exhausted retries")
