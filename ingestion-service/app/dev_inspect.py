"""Dev-only OCR & preprocessing inspection endpoint helper (never mounted when ENV != 'dev')."""

from __future__ import annotations

import base64
import inspect
import io
import logging
import tempfile
import time
from pathlib import Path
from typing import Literal
from uuid import UUID

import pymupdf as fitz
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from app.config import Settings
from app.models import IngestionBlock, SourceType
from app.parsers.docx_parser import parse_docx
from app.parsers.pdf_parser import (
    MAX_PDF_RENDER_SIDE_PX,
    MIN_EMBEDDED_IMAGE_PX,
    _is_scanned_or_vector_page,
    _normalize_bbox,
)
from app.parsers.pptx_parser import parse_pptx
from app.vision.gemini_vision import LlmCallRecord, capture_llm_calls
from app.vision.pipeline import _VisionBudget
from app.vision.preprocessor import (
    ImageQualityMetrics,
    _to_rgb_white_bg,
    open_and_preprocess_path,
    preprocess_image,
)

logger = logging.getLogger(__name__)

_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".heif"}
_HEIC_EXTENSIONS = {".heic", ".heif"}
_PREVIEW_MAX_SIDE_PX = 1600
_PDF_PREVIEW_DPI = 110
_PDF_PREVIEW_MAX_SIDE_PX = 1400
_ZERO_UUID = UUID(int=0)

MediaResolution = Literal[
    "MEDIA_RESOLUTION_LOW",
    "MEDIA_RESOLUTION_MEDIUM",
    "MEDIA_RESOLUTION_HIGH",
]
SharpenMode = Literal["auto", "on", "off"]
PageMode = Literal["vision", "native-pdf", "native-docx", "native-pptx"]

_MEDIA_RES_MAP: dict[str, MediaResolution] = {
    "LOW": "MEDIA_RESOLUTION_LOW",
    "MEDIA_RESOLUTION_LOW": "MEDIA_RESOLUTION_LOW",
    "MEDIUM": "MEDIA_RESOLUTION_MEDIUM",
    "MEDIA_RESOLUTION_MEDIUM": "MEDIA_RESOLUTION_MEDIUM",
    "HIGH": "MEDIA_RESOLUTION_HIGH",
    "MEDIA_RESOLUTION_HIGH": "MEDIA_RESOLUTION_HIGH",
}


class DevInspectMetrics(BaseModel):
    width: int
    height: int
    preprocessedBytes: int
    blurScore: float
    glareRatio: float
    meanLuma: float
    sharpened: bool
    exifRotated: bool


class DevInspectPage(BaseModel):
    pageNumber: int = Field(ge=1)
    mode: PageMode
    originalDataUrl: str | None = None
    preprocessedDataUrl: str | None = None
    metrics: DevInspectMetrics | None = None
    warning: str | None = None
    fullMarkdown: str
    blocks: list[IngestionBlock]


class DevInspectLlmCall(BaseModel):
    model: str
    status: Literal["ok", "error", "rate_limited"]
    httpStatus: int | None = None
    latencyMs: int
    mediaResolution: str | None = None
    imageCount: int
    promptTokens: int
    candidatesTokens: int
    thoughtsTokens: int
    totalTokens: int
    error: str | None = None


class DevInspectLlmUsage(BaseModel):
    called: bool
    callCount: int
    model: str
    promptTokens: int
    candidatesTokens: int
    thoughtsTokens: int
    totalTokens: int
    estimatedCostUsd: float
    calls: list[DevInspectLlmCall]


class DevInspectTraceStep(BaseModel):
    step: str
    engine: str
    status: Literal["ok", "skipped", "error"]
    latencyMs: int | None = None
    detail: str


class DevInspectResponse(BaseModel):
    fileName: str
    sourceType: SourceType
    originalBytes: int
    latencyMs: int
    model: str
    engine: str = "hybrid-yolo-v1"
    maxDimension: int
    sharpenMode: SharpenMode
    mediaResolution: MediaResolution
    totalPages: int
    truncated: bool = False
    partialWarning: str | None = None
    fullMarkdown: str
    blocks: list[IngestionBlock]
    pages: list[DevInspectPage]
    llmUsage: DevInspectLlmUsage
    trace: list[DevInspectTraceStep]


def _estimate_cost_usd(
    model: str,
    prompt_tokens: int,
    candidates_tokens: int,
    thoughts_tokens: int,
) -> float:
    """Estimate Gemini API cost using reference per-1M token rates."""
    normalized = model.strip().lower()
    if "flash-lite" in normalized:
        input_rate, output_rate = 0.10, 0.40
    else:
        input_rate, output_rate = 0.30, 2.50
    out_tokens = candidates_tokens + thoughts_tokens
    cost = (prompt_tokens * input_rate + out_tokens * output_rate) / 1_000_000.0
    return round(cost, 6)


def _build_llm_usage(model: str, records: list[LlmCallRecord]) -> DevInspectLlmUsage:
    calls = [
        DevInspectLlmCall(
            model=rec.model,
            status=rec.status if rec.status in ("ok", "error", "rate_limited") else "error",
            httpStatus=rec.http_status,
            latencyMs=rec.latency_ms,
            mediaResolution=rec.media_resolution,
            imageCount=rec.image_count,
            promptTokens=rec.prompt_tokens,
            candidatesTokens=rec.candidates_tokens,
            thoughtsTokens=rec.thoughts_tokens,
            totalTokens=rec.total_tokens,
            error=rec.error,
        )
        for rec in records
    ]
    prompt_total = sum(c.promptTokens for c in calls)
    cand_total = sum(c.candidatesTokens for c in calls)
    thoughts_total = sum(c.thoughtsTokens for c in calls)
    total = sum(c.totalTokens for c in calls)
    return DevInspectLlmUsage(
        called=len(calls) > 0,
        callCount=len(calls),
        model=calls[-1].model if calls else model,
        promptTokens=prompt_total,
        candidatesTokens=cand_total,
        thoughtsTokens=thoughts_total,
        totalTokens=total,
        estimatedCostUsd=_estimate_cost_usd(
            calls[-1].model if calls else model,
            prompt_total,
            cand_total,
            thoughts_total,
        ),
        calls=calls,
    )


def _build_trace(
    *,
    pages: list[DevInspectPage],
    all_blocks: list[IngestionBlock],
    deduped_warning: str | None,
    active_pipeline,
    settings: Settings,
    llm_usage: DevInspectLlmUsage,
) -> list[DevInspectTraceStep]:
    steps: list[DevInspectTraceStep] = []

    metrics_pages = [p.metrics for p in pages if p.metrics is not None]
    if metrics_pages:
        m = metrics_pages[0]
        detail = (
            f"{m.width}×{m.height}, blur={m.blurScore:.1f}, "
            f"glare={m.glareRatio * 100:.1f}%, "
            f"làm nét={'Có' if m.sharpened else 'Không'}, "
            f"EXIF={'Có' if m.exifRotated else 'Không'}"
        )
        if len(metrics_pages) > 1:
            detail += f" ({len(metrics_pages)} trang/ảnh)"
        steps.append(
            DevInspectTraceStep(
                step="Tiền xử lý ảnh",
                engine="PIL + NumPy",
                status="ok",
                detail=detail,
            )
        )
    else:
        steps.append(
            DevInspectTraceStep(
                step="Tiền xử lý ảnh",
                engine="PIL + NumPy",
                status="skipped",
                detail="Trang văn bản số hóa — không cần xử lý ảnh",
            )
        )

    layout_detector = getattr(active_pipeline, "_layout_detector", None)
    yolo_loaded = bool(getattr(layout_detector, "is_loaded", False))
    steps.append(
        DevInspectTraceStep(
            step="Phát hiện bố cục",
            engine="DocLayout-YOLO",
            status="ok" if yolo_loaded else "skipped",
            detail=(
                f"Đã phát hiện {len(all_blocks)} khối bố cục"
                if yolo_loaded
                else "YOLO chưa cấu hình — dùng ảnh đầy đủ"
            ),
        )
    )

    local_ocr_enabled = bool(
        getattr(active_pipeline, "_ocr_reader", None) is not None
        or getattr(settings, "enable_local_ocr", False)
    )
    paddle_blocks = sum(1 for b in all_blocks if b.ocrEngine == "paddleocr")
    fell_back_to_local = bool(
        deduped_warning and "local ocr" in deduped_warning.lower()
    )
    if paddle_blocks > 0 or (local_ocr_enabled and fell_back_to_local):
        detail = (
            f"Trích xuất được {paddle_blocks} khối bằng PaddleOCR"
            if paddle_blocks > 0
            else "Đã fallback về PaddleOCR cục bộ nhưng không đọc được chữ"
        )
        steps.append(
            DevInspectTraceStep(
                step="OCR cục bộ",
                engine="PaddleOCR",
                status="ok" if paddle_blocks > 0 else "error",
                detail=detail,
            )
        )
    else:
        steps.append(
            DevInspectTraceStep(
                step="OCR cục bộ",
                engine="PaddleOCR",
                status="skipped",
                detail=(
                    "Không cần chạy OCR cục bộ"
                    if local_ocr_enabled
                    else "ENABLE_LOCAL_OCR=false"
                ),
            )
        )

    if llm_usage.called:
        total_llm_ms = sum(c.latencyMs for c in llm_usage.calls)
        failed_calls = [c for c in llm_usage.calls if c.status != "ok"]
        if len(failed_calls) == len(llm_usage.calls):
            first_err = failed_calls[0].error or "Lỗi gọi Vision LLM"
            steps.append(
                DevInspectTraceStep(
                    step="Trích xuất Vision LLM",
                    engine=llm_usage.model,
                    status="error",
                    latencyMs=total_llm_ms,
                    detail=f"Thất bại {len(failed_calls)}/{llm_usage.callCount} lần — {first_err}",
                )
            )
        elif failed_calls:
            first_err = failed_calls[0].error or "Một số lần gọi thất bại"
            steps.append(
                DevInspectTraceStep(
                    step="Trích xuất Vision LLM",
                    engine=llm_usage.model,
                    status="error",
                    latencyMs=total_llm_ms,
                    detail=(
                        f"{llm_usage.callCount - len(failed_calls)}/{llm_usage.callCount} OK · "
                        f"{llm_usage.totalTokens} tokens · lỗi: {first_err}"
                    ),
                )
            )
        else:
            steps.append(
                DevInspectTraceStep(
                    step="Trích xuất Vision LLM",
                    engine=llm_usage.model,
                    status="ok",
                    latencyMs=total_llm_ms,
                    detail=(
                        f"{llm_usage.callCount} lần gọi · "
                        f"{llm_usage.totalTokens} tokens "
                        f"(in {llm_usage.promptTokens} / out {llm_usage.candidatesTokens})"
                    ),
                )
            )
    else:
        steps.append(
            DevInspectTraceStep(
                step="Trích xuất Vision LLM",
                engine=settings.ocr_model,
                status="skipped",
                detail="Không gọi LLM (0đ token)",
            )
        )

    return steps


def _normalize_media_resolution(raw: str) -> MediaResolution:
    key = raw.strip().upper()
    resolved = _MEDIA_RES_MAP.get(key)
    if resolved is None:
        raise ValueError(
            f"Unsupported mediaResolution: {raw!r}. Use LOW, MEDIUM, or HIGH."
        )
    return resolved


def _normalize_sharpen_mode(raw: str) -> SharpenMode:
    mode = raw.strip().lower()
    if mode not in ("auto", "on", "off"):
        raise ValueError(f"Unsupported sharpenMode: {raw!r}. Use auto, on, or off.")
    return mode  # type: ignore[return-value]


def _infer_source_type(file_name: str) -> tuple[SourceType, str]:
    safe_name = Path(file_name).name.strip() or "upload.bin"
    suffix = Path(safe_name).suffix.lower()
    if suffix == ".pdf":
        return "pdf", suffix
    if suffix == ".docx":
        return "docx", suffix
    if suffix == ".pptx":
        return "pptx", suffix
    if suffix in _IMAGE_EXTENSIONS:
        return "image", suffix
    raise ValueError(
        f"Unsupported file extension {suffix or '(none)'}. "
        "Supported: JPG, PNG, WEBP, HEIC, BMP, TIFF, PDF, DOCX, PPTX."
    )


def _encode_jpeg_bytes(image: Image.Image, max_side: int | None = None, quality: int = 85) -> bytes:
    rgb = _to_rgb_white_bg(image)
    if max_side is not None and max(rgb.size) > max_side:
        rgb = rgb.copy()
        rgb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def _to_data_url(jpeg_bytes: bytes) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(jpeg_bytes).decode("ascii")


def _to_metrics_model(metrics: ImageQualityMetrics, preprocessed_bytes: int) -> DevInspectMetrics:
    return DevInspectMetrics(
        width=metrics.width,
        height=metrics.height,
        preprocessedBytes=preprocessed_bytes,
        blurScore=round(metrics.blur_score, 2),
        glareRatio=round(metrics.glare_ratio, 4),
        meanLuma=round(metrics.mean_luma, 1),
        sharpened=metrics.sharpened,
        exifRotated=metrics.exif_rotated,
    )


def _unwrap_pipeline(pipeline):
    get_instance = getattr(pipeline, "_get_instance", None)
    if callable(get_instance):
        return get_instance()
    return pipeline


def _call_process_image(
    active_pipeline,
    *,
    image: Image.Image,
    page_number: int,
    start_block_index: int = 0,
    parent_bbox: list[float] | None = None,
    media_resolution: MediaResolution,
) -> tuple[list[IngestionBlock], str | None]:
    fn = active_pipeline.process_image
    kwargs: dict = {
        "image": image,
        "user_id": _ZERO_UUID,
        "media_id": _ZERO_UUID,
        "page_number": page_number,
        "start_block_index": start_block_index,
        "parent_bbox": parent_bbox,
    }
    try:
        sig = inspect.signature(fn)
        if "media_resolution" in sig.parameters or any(
            p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
        ):
            kwargs["media_resolution"] = media_resolution
    except (TypeError, ValueError):
        pass
    return fn(**kwargs)


class _RecordingVisualRunner:
    """Wraps pipeline.process_image to apply tuner settings and capture first image per page."""

    def __init__(
        self,
        active_pipeline,
        *,
        max_dimension: int,
        sharpen_mode: SharpenMode,
        media_resolution: MediaResolution,
    ) -> None:
        self._active_pipeline = active_pipeline
        self._max_dimension = max_dimension
        self._sharpen_mode = sharpen_mode
        self._media_resolution = media_resolution
        self.snapshots: dict[int, tuple[str, str, DevInspectMetrics]] = {}

    def process_image(
        self,
        image: Image.Image,
        user_id: UUID,
        media_id: UUID,
        page_number: int,
        start_block_index: int = 0,
        parent_bbox: list[float] | None = None,
    ) -> tuple[list[IngestionBlock], str | None]:
        orig_bytes = _encode_jpeg_bytes(image, max_side=_PREVIEW_MAX_SIDE_PX, quality=85)
        preprocessed_img, metrics = preprocess_image(
            image,
            max_dimension=self._max_dimension,
            sharpen_mode=self._sharpen_mode,
        )
        prep_bytes = _encode_jpeg_bytes(preprocessed_img, max_side=None, quality=85)
        if page_number not in self.snapshots:
            self.snapshots[page_number] = (
                _to_data_url(orig_bytes),
                _to_data_url(prep_bytes),
                _to_metrics_model(metrics, len(prep_bytes)),
            )
        return _call_process_image(
            self._active_pipeline,
            image=preprocessed_img,
            page_number=page_number,
            start_block_index=start_block_index,
            parent_bbox=parent_bbox,
            media_resolution=self._media_resolution,
        )


def _inspect_image(
    tmp_path: Path,
    suffix: str,
    active_pipeline,
    *,
    max_dimension: int,
    sharpen_mode: SharpenMode,
    media_resolution: MediaResolution,
) -> tuple[list[DevInspectPage], int, bool, list[str]]:
    try:
        with Image.open(tmp_path) as raw_img:
            orig_bytes = _encode_jpeg_bytes(raw_img, max_side=_PREVIEW_MAX_SIDE_PX, quality=85)
    except (UnidentifiedImageError, OSError) as exc:
        if suffix in _HEIC_EXTENSIONS:
            raise ValueError(
                "Cannot decode HEIC/HEIF image in this environment (pillow-heif is not installed). "
                "Convert to JPG/PNG or install pillow-heif locally."
            ) from exc
        raise ValueError(f"Cannot decode image file: {exc}") from exc

    preprocessed_img, metrics = open_and_preprocess_path(
        tmp_path,
        max_dimension=max_dimension,
        sharpen_mode=sharpen_mode,
    )
    prep_bytes = _encode_jpeg_bytes(preprocessed_img, max_side=None, quality=85)

    blocks, warning = _call_process_image(
        active_pipeline,
        image=preprocessed_img,
        page_number=1,
        start_block_index=0,
        media_resolution=media_resolution,
    )
    page_md = "\n\n".join(b.contentMarkdown for b in blocks if b.contentMarkdown.strip())
    page = DevInspectPage(
        pageNumber=1,
        mode="vision",
        originalDataUrl=_to_data_url(orig_bytes),
        preprocessedDataUrl=_to_data_url(prep_bytes),
        metrics=_to_metrics_model(metrics, len(prep_bytes)),
        warning=warning,
        fullMarkdown=page_md,
        blocks=blocks,
    )
    warnings = [warning] if warning else []
    return [page], 1, False, warnings


def _inspect_pdf(
    tmp_path: Path,
    active_pipeline,
    *,
    max_dimension: int,
    sharpen_mode: SharpenMode,
    media_resolution: MediaResolution,
    max_pages: int,
) -> tuple[list[DevInspectPage], int, bool, list[str]]:
    with tmp_path.open("rb") as fh:
        head = fh.read(1024)
    if b"%PDF-" not in head:
        raise ValueError("File does not have a valid PDF signature")

    pages: list[DevInspectPage] = []
    warnings: list[str] = []

    doc = fitz.open(str(tmp_path))
    try:
        total_pages = max(1, doc.page_count)
        pages_to_process = min(doc.page_count, max_pages)
        truncated = doc.page_count > max_pages

        for page_idx in range(pages_to_process):
            page = doc.load_page(page_idx)
            page_number = page_idx + 1
            page_w = float(page.rect.width)
            page_h = float(page.rect.height)
            longest_pt = max(page_w, page_h, 1.0)

            preview_dpi = max(
                50,
                min(_PDF_PREVIEW_DPI, int(_PDF_PREVIEW_MAX_SIDE_PX * 72.0 / longest_pt)),
            )
            preview_pix = page.get_pixmap(dpi=preview_dpi)
            with Image.open(io.BytesIO(preview_pix.tobytes("png"))) as prev_img:
                orig_preview_bytes = _encode_jpeg_bytes(
                    prev_img, max_side=_PDF_PREVIEW_MAX_SIDE_PX, quality=82
                )
            original_data_url = _to_data_url(orig_preview_bytes)

            raw_text = page.get_text("text").strip()
            page_blocks: list[IngestionBlock] = []
            page_warnings: list[str] = []
            preprocessed_data_url: str | None = None
            page_metrics: DevInspectMetrics | None = None

            if _is_scanned_or_vector_page(page, len(raw_text), raw_text=raw_text):
                effective_dpi = max(72, min(150, int(MAX_PDF_RENDER_SIDE_PX * 72.0 / longest_pt)))
                pix = page.get_pixmap(dpi=effective_dpi)
                with Image.open(io.BytesIO(pix.tobytes("png"))) as pil_img:
                    prep_img, metrics = preprocess_image(
                        pil_img,
                        max_dimension=max_dimension,
                        sharpen_mode=sharpen_mode,
                    )
                prep_bytes = _encode_jpeg_bytes(prep_img, max_side=None, quality=85)
                preprocessed_data_url = _to_data_url(prep_bytes)
                page_metrics = _to_metrics_model(metrics, len(prep_bytes))

                vision_blocks, warn = _call_process_image(
                    active_pipeline,
                    image=prep_img,
                    page_number=page_number,
                    start_block_index=0,
                    media_resolution=media_resolution,
                )
                page_blocks.extend(vision_blocks)
                if warn:
                    page_warnings.append(warn)
                mode: PageMode = "vision"
            else:
                mode = "native-pdf"
                next_block_idx = 0
                raw_blocks = page.get_text("blocks")
                text_blocks = [
                    b for b in raw_blocks if len(b) >= 7 and b[6] == 0 and str(b[4]).strip()
                ]
                text_blocks.sort(key=lambda b: (round(float(b[1]), 1), float(b[0])))

                for tb in text_blocks:
                    text = str(tb[4]).strip()
                    bbox = _normalize_bbox(
                        fitz.Rect(tb[0], tb[1], tb[2], tb[3]),
                        page_w,
                        page_h,
                    )
                    page_blocks.append(
                        IngestionBlock(
                            pageNumber=page_number,
                            blockIndex=next_block_idx,
                            blockType="text",
                            bbox=bbox,
                            contentMarkdown=text,
                            ocrEngine="native-pdf",
                            confidence=1.0,
                            croppedStoragePath=None,
                        )
                    )
                    next_block_idx += 1

                seen_xrefs: set[int] = set()
                for img_info in page.get_images(full=True):
                    xref = int(img_info[0])
                    if xref in seen_xrefs:
                        continue
                    seen_xrefs.add(xref)
                    extracted = doc.extract_image(xref)
                    if not extracted:
                        continue
                    if (
                        int(extracted.get("width", 0)) < MIN_EMBEDDED_IMAGE_PX
                        or int(extracted.get("height", 0)) < MIN_EMBEDDED_IMAGE_PX
                    ):
                        continue
                    img_bytes = extracted.get("image")
                    if not img_bytes:
                        continue
                    try:
                        with Image.open(io.BytesIO(img_bytes)) as pil_img:
                            prep_img, metrics = preprocess_image(
                                pil_img,
                                max_dimension=max_dimension,
                                sharpen_mode=sharpen_mode,
                            )
                    except Exception:
                        logger.warning("Skipping unreadable embedded PDF image xref=%s", xref)
                        continue

                    if preprocessed_data_url is None:
                        prep_bytes = _encode_jpeg_bytes(prep_img, max_side=None, quality=85)
                        preprocessed_data_url = _to_data_url(prep_bytes)
                        page_metrics = _to_metrics_model(metrics, len(prep_bytes))

                    img_rects = page.get_image_rects(xref)
                    parent_bbox = (
                        _normalize_bbox(img_rects[0], page_w, page_h) if img_rects else None
                    )
                    img_blocks, warn = _call_process_image(
                        active_pipeline,
                        image=prep_img,
                        page_number=page_number,
                        start_block_index=next_block_idx,
                        parent_bbox=parent_bbox,
                        media_resolution=media_resolution,
                    )
                    page_blocks.extend(img_blocks)
                    next_block_idx += len(img_blocks)
                    if warn:
                        page_warnings.append(warn)

            deduped_warn = "; ".join(dict.fromkeys(page_warnings)) if page_warnings else None
            if deduped_warn:
                warnings.append(deduped_warn)
            page_md = "\n\n".join(b.contentMarkdown for b in page_blocks if b.contentMarkdown.strip())
            pages.append(
                DevInspectPage(
                    pageNumber=page_number,
                    mode=mode,
                    originalDataUrl=original_data_url,
                    preprocessedDataUrl=preprocessed_data_url,
                    metrics=page_metrics,
                    warning=deduped_warn,
                    fullMarkdown=page_md,
                    blocks=page_blocks,
                )
            )
    finally:
        doc.close()

    return pages, total_pages, truncated, warnings


def _inspect_office(
    tmp_path: Path,
    source_type: Literal["docx", "pptx"],
    active_pipeline,
    *,
    max_dimension: int,
    sharpen_mode: SharpenMode,
    media_resolution: MediaResolution,
    max_pages: int,
) -> tuple[list[DevInspectPage], int, bool, list[str]]:
    runner = _RecordingVisualRunner(
        active_pipeline,
        max_dimension=max_dimension,
        sharpen_mode=sharpen_mode,
        media_resolution=media_resolution,
    )
    if source_type == "docx":
        result = parse_docx(
            file_path=tmp_path,
            user_id=_ZERO_UUID,
            media_id=_ZERO_UUID,
            max_words=15000,
            visual_runner=runner,
        )
        mode: PageMode = "native-docx"
    else:
        result = parse_pptx(
            file_path=tmp_path,
            user_id=_ZERO_UUID,
            media_id=_ZERO_UUID,
            max_pages=max_pages,
            visual_runner=runner,
        )
        mode = "native-pptx"

    grouped: dict[int, list[IngestionBlock]] = {}
    for block in result.blocks:
        grouped.setdefault(block.pageNumber, []).append(block)

    page_numbers = sorted(set(grouped.keys()) | set(runner.snapshots.keys())) or [1]
    pages: list[DevInspectPage] = []
    for pnum in page_numbers:
        pblocks = grouped.get(pnum, [])
        snap = runner.snapshots.get(pnum)
        orig_url = snap[0] if snap else None
        prep_url = snap[1] if snap else None
        metrics = snap[2] if snap else None
        page_md = "\n\n".join(b.contentMarkdown for b in pblocks if b.contentMarkdown.strip())
        pages.append(
            DevInspectPage(
                pageNumber=pnum,
                mode=mode,
                originalDataUrl=orig_url,
                preprocessedDataUrl=prep_url,
                metrics=metrics,
                warning=None,
                fullMarkdown=page_md,
                blocks=pblocks,
            )
        )

    warnings = [result.partialWarning] if result.partialWarning else []
    return pages, result.totalPageCount, result.truncated, warnings


def inspect_bytes(
    *,
    raw_bytes: bytes,
    file_name: str,
    pipeline,
    settings: Settings,
    max_dimension: int = 1600,
    sharpen_mode: str = "auto",
    media_resolution: str = "MEDIA_RESOLUTION_HIGH",
    max_pages: int = 20,
) -> DevInspectResponse:
    """Run local preprocessing + OCR inspection on raw uploaded bytes without S3/Auth."""
    if not raw_bytes:
        raise ValueError("Request body is empty")
    if len(raw_bytes) > settings.max_download_bytes:
        raise ValueError(
            f"File exceeds max size of {settings.max_download_bytes} bytes"
        )
    if not (400 <= max_dimension <= 2400):
        raise ValueError("maxDimension must be between 400 and 2400")
    if not (1 <= max_pages <= 50):
        raise ValueError("maxPages must be between 1 and 50")

    resolved_sharpen = _normalize_sharpen_mode(sharpen_mode)
    resolved_media_res = _normalize_media_resolution(media_resolution)
    safe_name = Path(file_name).name.strip() or "upload.bin"
    source_type, suffix = _infer_source_type(safe_name)

    started = time.perf_counter()
    active_pipeline = _unwrap_pipeline(pipeline)
    budget_local = getattr(active_pipeline, "_budget_local", None)
    had_budget = budget_local is not None and hasattr(budget_local, "budget")
    prev_budget = getattr(budget_local, "budget", None) if had_budget else None

    if budget_local is not None:
        budget_local.budget = _VisionBudget(settings.max_vision_calls_per_doc)

    try:
        with capture_llm_calls() as llm_calls:
            with tempfile.TemporaryDirectory(prefix="gmp-dev-inspect-") as tmp_dir:
                tmp_path = Path(tmp_dir) / f"upload{suffix}"
                tmp_path.write_bytes(raw_bytes)

                if source_type == "image":
                    pages, total_pages, truncated, warnings = _inspect_image(
                        tmp_path,
                        suffix,
                        active_pipeline,
                        max_dimension=max_dimension,
                        sharpen_mode=resolved_sharpen,
                        media_resolution=resolved_media_res,
                    )
                elif source_type == "pdf":
                    pages, total_pages, truncated, warnings = _inspect_pdf(
                        tmp_path,
                        active_pipeline,
                        max_dimension=max_dimension,
                        sharpen_mode=resolved_sharpen,
                        media_resolution=resolved_media_res,
                        max_pages=max_pages,
                    )
                else:
                    pages, total_pages, truncated, warnings = _inspect_office(
                        tmp_path,
                        source_type,
                        active_pipeline,
                        max_dimension=max_dimension,
                        sharpen_mode=resolved_sharpen,
                        media_resolution=resolved_media_res,
                        max_pages=max_pages,
                    )
    finally:
        if budget_local is not None:
            budget_local.budget = prev_budget

    elapsed_ms = int(round((time.perf_counter() - started) * 1000))
    all_blocks = [block for page in pages for block in page.blocks]
    full_markdown = "\n\n".join(b.contentMarkdown for b in all_blocks if b.contentMarkdown.strip())
    deduped_warning = "; ".join(dict.fromkeys(warnings)) if warnings else None
    llm_usage = _build_llm_usage(settings.ocr_model, llm_calls)
    trace = _build_trace(
        pages=pages,
        all_blocks=all_blocks,
        deduped_warning=deduped_warning,
        active_pipeline=active_pipeline,
        settings=settings,
        llm_usage=llm_usage,
    )

    return DevInspectResponse(
        fileName=safe_name,
        sourceType=source_type,
        originalBytes=len(raw_bytes),
        latencyMs=elapsed_ms,
        model=settings.ocr_model,
        engine="hybrid-yolo-v1",
        maxDimension=max_dimension,
        sharpenMode=resolved_sharpen,
        mediaResolution=resolved_media_res,
        totalPages=total_pages,
        truncated=truncated,
        partialWarning=deduped_warning,
        fullMarkdown=full_markdown,
        blocks=all_blocks,
        pages=pages,
        llmUsage=llm_usage,
        trace=trace,
    )
