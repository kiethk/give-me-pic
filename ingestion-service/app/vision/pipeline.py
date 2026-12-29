from __future__ import annotations

import io
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Callable
from uuid import UUID

from PIL import Image

from app.config import Settings
from app.models import IngestionBlock, IngestionResult
from app.parsers.docx_parser import parse_docx
from app.parsers.pdf_parser import VisualPageRunner, parse_pdf
from app.parsers.pptx_parser import parse_pptx
from app.s3_client import CropUploader
from app.security import build_crop_object_key
from app.vision.gemini_vision import (
    MAX_BATCH_SIZE,
    GeminiVisionClient,
    VisionApiError,
    VisionRateLimitError,
)
from app.vision.layout_detector import DetectedRegion, DocLayoutDetector
from app.vision.ocr_reader import PaddleOcrReader

logger = logging.getLogger(__name__)

PADDLE_CONFIDENCE_THRESHOLD = 0.85
MAX_CROP_DIMENSION_PX = 1200
FIGURE_FALLBACK_PLACEHOLDER = "[Visual diagram — AI description temporarily unavailable]"


def _is_likely_sparse_paddle_miss(ocr_text: str, crop: Image.Image) -> bool:
    """Detect when Latin/VI PaddleOCR only caught a few stray digits/letters on a large CJK/non-Latin region."""
    cleaned = ocr_text.strip()
    if not cleaned:
        return True
    crop_area = crop.width * crop.height
    return crop_area >= 40_000 and len(cleaned) < 8


class _VisionBudget:
    """Thread-safe per-document Gemini Vision API call counter."""

    def __init__(self, max_calls: int) -> None:
        self._max_calls = max(0, max_calls)
        self._used = 0
        self._lock = threading.Lock()

    def try_consume(self) -> bool:
        with self._lock:
            if self._used >= self._max_calls:
                return False
            self._used += 1
            return True


def _crop_region(image: Image.Image, bbox: list[float]) -> Image.Image:
    w, h = image.size
    x1 = max(0, min(w - 1, int(round(bbox[0] * w))))
    y1 = max(0, min(h - 1, int(round(bbox[1] * h))))
    x2 = max(x1 + 1, min(w, int(round(bbox[2] * w))))
    y2 = max(y1 + 1, min(h, int(round(bbox[3] * h))))
    return image.crop((x1, y1, x2, y2))


def _encode_crop_png(crop: Image.Image) -> bytes:
    img = crop.convert("RGB")
    w, h = img.size
    longest = max(w, h)
    if longest > MAX_CROP_DIMENSION_PX:
        scale = MAX_CROP_DIMENSION_PX / float(longest)
        img = img.resize(
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            Image.Resampling.BICUBIC,
        )
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _project_bbox(child: list[float], parent: list[float] | None) -> list[float]:
    if parent is None:
        return [max(0.0, min(1.0, v)) for v in child]
    pw = parent[2] - parent[0]
    ph = parent[3] - parent[1]
    return [
        max(0.0, min(1.0, parent[0] + child[0] * pw)),
        max(0.0, min(1.0, parent[1] + child[1] * ph)),
        max(0.0, min(1.0, parent[0] + child[2] * pw)),
        max(0.0, min(1.0, parent[1] + child[3] * ph)),
    ]


@dataclass
class _PendingVisionItem:
    slot_index: int
    region: DetectedRegion
    crop: Image.Image
    paddle_fallback_text: str
    paddle_fallback_conf: float


class IngestionPipeline(VisualPageRunner):
    """Orchestrates document parsing + DocLayout-YOLO + PaddleOCR + Gemini Vision hybrid extraction."""

    def __init__(
        self,
        settings: Settings,
        layout_detector: DocLayoutDetector | None = None,
        ocr_reader: PaddleOcrReader | None = None,
        gemini_client: GeminiVisionClient | None = None,
        crop_uploader: CropUploader | None = None,
        visual_runner: VisualPageRunner | None = None,
    ) -> None:
        self._settings = settings
        self._layout_detector = layout_detector or DocLayoutDetector(
            model_path=settings.yolo_model_path
        )
        self._local_ocr_enabled = bool(getattr(settings, "enable_local_ocr", True))
        if ocr_reader is not None:
            self._ocr_reader: PaddleOcrReader | None = ocr_reader
        elif self._local_ocr_enabled:
            self._ocr_reader = PaddleOcrReader(lang="vi")
        else:
            self._ocr_reader = None
        self._gemini_client = gemini_client or GeminiVisionClient(settings=settings)
        self._crop_uploader = crop_uploader or CropUploader(settings=settings)
        self._visual_runner = visual_runner or self
        self._budget_local = threading.local()

    def _run_local_ocr(self, image: Image.Image) -> tuple[str, float]:
        if self._ocr_reader is None:
            return "", 0.0
        return self._ocr_reader.read_text(image)

    @property
    def models_loaded(self) -> bool:
        return bool(self._layout_detector.is_loaded or self._gemini_client.is_configured)

    def _current_budget(self) -> _VisionBudget:
        budget = getattr(self._budget_local, "budget", None)
        if budget is None:
            budget = _VisionBudget(self._settings.max_vision_calls_per_doc)
        return budget

    def process(
        self,
        file_path: Path,
        source_type: str,
        user_id: UUID,
        media_id: UUID,
        max_pages: int,
        max_words: int,
        progress_cb: Callable[[int, int], None] | None = None,
    ) -> IngestionResult:
        self._budget_local.budget = _VisionBudget(self._settings.max_vision_calls_per_doc)
        try:
            if source_type == "pdf":
                return parse_pdf(
                    file_path=file_path,
                    user_id=user_id,
                    media_id=media_id,
                    max_pages=max_pages,
                    visual_runner=self._visual_runner,
                    progress_cb=progress_cb,
                )
            if source_type == "docx":
                return parse_docx(
                    file_path=file_path,
                    user_id=user_id,
                    media_id=media_id,
                    max_words=max_words,
                    visual_runner=self._visual_runner,
                    progress_cb=progress_cb,
                )
            if source_type == "pptx":
                return parse_pptx(
                    file_path=file_path,
                    user_id=user_id,
                    media_id=media_id,
                    max_pages=max_pages,
                    visual_runner=self._visual_runner,
                    progress_cb=progress_cb,
                )
            if source_type == "image":
                with Image.open(file_path) as pil_img:
                    rgb_img = pil_img.convert("RGB")
                blocks, warning = self._visual_runner.process_image(
                    image=rgb_img,
                    user_id=user_id,
                    media_id=media_id,
                    page_number=1,
                    start_block_index=0,
                )
                if progress_cb is not None:
                    progress_cb(1, 1)
                full_markdown = "\n\n".join(
                    b.contentMarkdown for b in blocks if b.contentMarkdown.strip()
                )
                confs = [b.confidence for b in blocks if b.confidence is not None]
                avg_conf = sum(confs) / len(confs) if confs else None
                return IngestionResult(
                    engine="hybrid-yolo-v1",
                    totalPageCount=1,
                    processedPageCount=1,
                    truncated=False,
                    partialWarning=warning,
                    averageConfidence=avg_conf,
                    fullMarkdown=full_markdown,
                    blocks=blocks,
                )
            raise ValueError(f"Unsupported source_type: {source_type}")
        finally:
            self._budget_local.budget = None

    def process_image(
        self,
        image: Image.Image,
        user_id: UUID,
        media_id: UUID,
        page_number: int,
        start_block_index: int = 0,
        parent_bbox: list[float] | None = None,
    ) -> tuple[list[IngestionBlock], str | None]:
        budget = self._current_budget()
        regions = self._layout_detector.detect(image)
        warnings: list[str] = []

        # Fallback when YOLO detects 0 confident regions (e.g. close-up whiteboard)
        if not regions:
            full_bbox = _project_bbox([0.0, 0.0, 1.0, 1.0], parent_bbox)
            text, engine, conf, warn = self._extract_full_image_fallback(image, budget)
            if warn:
                warnings.append(warn)
            if not text.strip():
                return [], "; ".join(warnings) if warnings else None
            return (
                [
                    IngestionBlock(
                        pageNumber=page_number,
                        blockIndex=start_block_index,
                        blockType="text",
                        bbox=full_bbox,
                        contentMarkdown=text,
                        ocrEngine=engine,
                        confidence=conf,
                        croppedStoragePath=None,
                    )
                ],
                "; ".join(warnings) if warnings else None,
            )

        results: list[IngestionBlock | None] = [None] * len(regions)
        pending_batch: list[_PendingVisionItem] = []

        for idx, region in enumerate(regions):
            block_index = start_block_index + idx
            crop = _crop_region(image, region.bbox)
            projected_bbox = _project_bbox(region.bbox, parent_bbox)

            if region.block_type in ("text", "title", "caption"):
                if self._ocr_reader is None:
                    pending_batch.append(
                        _PendingVisionItem(
                            slot_index=idx,
                            region=region,
                            crop=crop,
                            paddle_fallback_text="",
                            paddle_fallback_conf=0.0,
                        )
                    )
                else:
                    ocr_text, ocr_conf = self._run_local_ocr(crop)
                    if (
                        ocr_text.strip()
                        and ocr_conf >= PADDLE_CONFIDENCE_THRESHOLD
                        and not _is_likely_sparse_paddle_miss(ocr_text, crop)
                    ):
                        results[idx] = IngestionBlock(
                            pageNumber=page_number,
                            blockIndex=block_index,
                            blockType=region.block_type,
                            bbox=projected_bbox,
                            contentMarkdown=ocr_text,
                            ocrEngine="paddleocr",
                            confidence=ocr_conf,
                            croppedStoragePath=None,
                        )
                    else:
                        pending_batch.append(
                            _PendingVisionItem(
                                slot_index=idx,
                                region=region,
                                crop=crop,
                                paddle_fallback_text=ocr_text,
                                paddle_fallback_conf=ocr_conf,
                            )
                        )
            elif region.block_type in ("equation", "table"):
                pending_batch.append(
                    _PendingVisionItem(
                        slot_index=idx,
                        region=region,
                        crop=crop,
                        paddle_fallback_text="",
                        paddle_fallback_conf=0.0,
                    )
                )
            elif region.block_type == "figure":
                cropped_path: str | None = None
                try:
                    crop_key = build_crop_object_key(user_id, media_id, page_number, block_index)
                    png_bytes = _encode_crop_png(crop)
                    if self._crop_uploader.is_configured:
                        cropped_path = self._crop_uploader.upload_png(crop_key, png_bytes)
                except Exception as exc:
                    logger.warning("Failed to upload cropped figure: %s", exc)
                    warnings.append("Some figure crops could not be uploaded")

                md = FIGURE_FALLBACK_PLACEHOLDER
                engine = "crop-only"
                conf: float | None = None

                if budget.try_consume():
                    try:
                        md = self._gemini_client.extract_single(crop, "figure")
                        engine = "gemini-vision"
                        conf = 0.95
                    except (VisionRateLimitError, VisionApiError) as exc:
                        logger.warning("Gemini Vision failed for figure block: %s", exc)
                        warnings.append("Some visual diagrams fell back to placeholder descriptions")
                else:
                    warnings.append("Vision call budget reached; some diagrams need manual review")

                results[idx] = IngestionBlock(
                    pageNumber=page_number,
                    blockIndex=block_index,
                    blockType="figure",
                    bbox=projected_bbox,
                    contentMarkdown=md,
                    ocrEngine=engine,
                    confidence=conf,
                    croppedStoragePath=cropped_path,
                )

        # Process batched equation/table/low-conf text regions (up to 4 per Vision call)
        for batch_start in range(0, len(pending_batch), MAX_BATCH_SIZE):
            batch = pending_batch[batch_start : batch_start + MAX_BATCH_SIZE]
            batch_outputs: list[str] | None = None

            if budget.try_consume():
                try:
                    batch_outputs = self._gemini_client.extract_batch(
                        [(item.crop, item.region.block_type) for item in batch]
                    )
                except (VisionRateLimitError, VisionApiError) as exc:
                    logger.warning("Gemini Vision batch failed: %s", exc)
                    warnings.append(
                        "Some blocks fell back to local OCR due to Vision service limits"
                        if self._ocr_reader is not None
                        else "Vision extraction unavailable for some blocks due to Vision service limits"
                    )
            else:
                warnings.append(
                    "Vision call budget reached; some blocks fell back to local OCR"
                    if self._ocr_reader is not None
                    else "Vision call budget reached; some blocks could not be extracted"
                )

            for pos, item in enumerate(batch):
                block_index = start_block_index + item.slot_index
                projected_bbox = _project_bbox(item.region.bbox, parent_bbox)
                if batch_outputs is not None and pos < len(batch_outputs) and batch_outputs[pos].strip():
                    md = batch_outputs[pos].strip()
                    engine = "gemini-vision"
                    conf = 0.92
                else:
                    fallback_text = item.paddle_fallback_text
                    fallback_conf = item.paddle_fallback_conf
                    if not fallback_text.strip():
                        fallback_text, fallback_conf = self._run_local_ocr(item.crop)
                    md = fallback_text.strip() or "[Region text unavailable]"
                    engine = "paddleocr" if fallback_text.strip() else "fallback"
                    conf = fallback_conf if fallback_text.strip() else None

                results[item.slot_index] = IngestionBlock(
                    pageNumber=page_number,
                    blockIndex=block_index,
                    blockType=item.region.block_type,
                    bbox=projected_bbox,
                    contentMarkdown=md,
                    ocrEngine=engine,
                    confidence=conf,
                    croppedStoragePath=None,
                )

        final_blocks = [b for b in results if b is not None]
        deduped_warning = "; ".join(dict.fromkeys(warnings)) if warnings else None
        return final_blocks, deduped_warning

    def _extract_full_image_fallback(
        self,
        image: Image.Image,
        budget: _VisionBudget,
    ) -> tuple[str, str, float | None, str | None]:
        if budget.try_consume():
            try:
                text = self._gemini_client.extract_single(image, "default")
                return text, "gemini-vision", 0.92, None
            except (VisionRateLimitError, VisionApiError) as exc:
                logger.warning("Gemini Vision full-image fallback failed: %s", exc)
                ocr_text, ocr_conf = self._run_local_ocr(image)
                return (
                    ocr_text,
                    "paddleocr" if ocr_text.strip() else "fallback",
                    ocr_conf if ocr_text.strip() else None,
                    "Vision extraction failed; fell back to local OCR"
                    if self._ocr_reader is not None
                    else "Vision extraction unavailable",
                )

        ocr_text, ocr_conf = self._run_local_ocr(image)
        return (
            ocr_text,
            "paddleocr" if ocr_text.strip() else "fallback",
            ocr_conf if ocr_text.strip() else None,
            "Vision call budget reached; fell back to local OCR"
            if self._ocr_reader is not None
            else "Vision call budget reached",
        )
