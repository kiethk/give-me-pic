from __future__ import annotations

import base64
import io
import logging
import re
import time

import httpx
from PIL import Image

from app.config import Settings

logger = logging.getLogger(__name__)

MAX_IMAGE_DIMENSION_PX = 1200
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
        "If it is a chart or graph, extract axes, units, data values, and key trends."
    ),
    "default": (
        "Extract all text in its original language and script (including Vietnamese, English, "
        "Japanese, Korean, Chinese, and any other script) and any equations from this study image "
        "as clean Markdown. Preserve headings, lists, and LaTeX equations ($...$). "
        "Do not translate, omit non-Latin text, or include conversational commentary. "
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
            Image.Resampling.BICUBIC,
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
    if not parts or not isinstance(parts[0].get("text"), str):
        raise VisionApiError("Gemini Vision candidate missing text")
    return parts[0]["text"].strip()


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

    def extract_single(self, image: Image.Image, block_type: str) -> str:
        prompt = PROMPTS.get(block_type, PROMPTS["default"])
        parts = [
            {
                "inlineData": {
                    "mimeType": "image/jpeg",
                    "data": _encode_image_jpeg_b64(image),
                }
            },
            {"text": prompt},
        ]
        return self._generate_with_retry(parts)

    def extract_batch(self, items: list[tuple[Image.Image, str]]) -> list[str]:
        if not items:
            return []
        if len(items) == 1:
            return [self.extract_single(items[0][0], items[0][1])]
        if len(items) > MAX_BATCH_SIZE:
            results: list[str] = []
            for start in range(0, len(items), MAX_BATCH_SIZE):
                results.extend(self.extract_batch(items[start : start + MAX_BATCH_SIZE]))
            return results

        parts: list[dict] = []
        instructions: list[str] = [
            f"You are given {len(items)} cropped study regions. "
            "Extract each region accurately and return your response strictly using "
            "markers [BLOCK_0], [BLOCK_1], etc. in order, with no extra commentary."
        ]
        for idx, (img, btype) in enumerate(items):
            parts.append(
                {
                    "inlineData": {
                        "mimeType": "image/jpeg",
                        "data": _encode_image_jpeg_b64(img),
                    }
                }
            )
            rule = PROMPTS.get(btype, PROMPTS["default"])
            instructions.append(f"[BLOCK_{idx}] ({btype}): {rule}")

        parts.append({"text": "\n".join(instructions)})
        raw = self._generate_with_retry(parts)
        return _parse_batch_response(raw, len(items))

    def _generate_with_retry(self, parts: list[dict]) -> str:
        if not self.is_configured:
            raise VisionApiError("GEMINI_API_KEY is not configured")

        url = f"{self._base_url}/models/{self._model}:generateContent"
        params = {"key": self._api_key} if self._api_key else {}
        headers = {"Content-Type": "application/json"}
        if self._proxy_secret:
            headers["X-Gemini-Proxy-Secret"] = self._proxy_secret
            headers["X-Proxy-Secret"] = self._proxy_secret

        body = {"contents": [{"role": "user", "parts": parts}]}

        with httpx.Client(timeout=httpx.Timeout(60.0), transport=self._transport) as client:
            for attempt in range(self._max_retries):
                try:
                    resp = client.post(url, params=params, headers=headers, json=body)
                except httpx.TimeoutException as exc:
                    if attempt == self._max_retries - 1:
                        raise VisionApiError("Gemini Vision request timed out") from exc
                    time.sleep(self._base_delay_seconds * (2**attempt))
                    continue

                if resp.status_code == 429:
                    if attempt == self._max_retries - 1:
                        raise VisionRateLimitError("Gemini Vision returned 429 rate limit")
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
                        raise VisionApiError(f"Gemini Vision server error {resp.status_code}")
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
                    raise VisionApiError(f"Gemini Vision client error {resp.status_code}{detail}")

                return _extract_candidate_text(resp.json())

        raise VisionRateLimitError("Gemini Vision exhausted retries")
