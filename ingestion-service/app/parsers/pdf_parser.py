from __future__ import annotations

import io
import logging
import re
from pathlib import Path
from typing import Callable, Protocol
from uuid import UUID

import pymupdf as fitz
from PIL import Image

from app.models import IngestionBlock, IngestionResult
from app.vision.preprocessor import preprocess_image

logger = logging.getLogger(__name__)

PDF_BATCH_SIZE = 5
SCANNED_MIN_CHARS = 40
SCANNED_IMAGE_AREA_THRESHOLD = 0.50
SCANNED_DRAWING_AREA_THRESHOLD = 0.25
MIN_EMBEDDED_IMAGE_PX = 120
MAX_PDF_RENDER_SIDE_PX = 2048
_CID_TOKEN_RE = re.compile(r"\(cid:\d+\)")


class VisualPageRunner(Protocol):
    def process_image(
        self,
        image: Image.Image,
        user_id: UUID,
        media_id: UUID,
        page_number: int,
        start_block_index: int = 0,
        parent_bbox: list[float] | None = None,
    ) -> tuple[list[IngestionBlock], str | None]:
        ...


def _normalize_bbox(rect: fitz.Rect, page_width: float, page_height: float) -> list[float]:
    w = max(page_width, 1.0)
    h = max(page_height, 1.0)
    return [
        max(0.0, min(1.0, rect.x0 / w)),
        max(0.0, min(1.0, rect.y0 / h)),
        max(0.0, min(1.0, rect.x1 / w)),
        max(0.0, min(1.0, rect.y1 / h)),
    ]


def _has_corrupted_font_encoding(raw_text: str) -> bool:
    """Detect broken ToUnicode CMaps (replacement chars, Private Use Area, or cid tokens)."""
    if len(raw_text) < 20:
        return False
    total = len(raw_text)
    replacement_count = raw_text.count("\ufffd")
    if (replacement_count / total) >= 0.05:
        return True
    pua_count = sum(1 for ch in raw_text if 0xE000 <= ord(ch) <= 0xF8FF)
    if (pua_count / total) >= 0.05:
        return True
    if len(_CID_TOKEN_RE.findall(raw_text)) >= 3:
        return True
    return False


def _is_scanned_or_vector_page(page: fitz.Page, char_count: int, raw_text: str = "") -> bool:
    if _has_corrupted_font_encoding(raw_text):
        return True
    if char_count >= SCANNED_MIN_CHARS:
        return False

    page_rect = page.rect
    page_area = max(page_rect.width * page_rect.height, 1.0)

    image_area = 0.0
    for info in page.get_image_info(xrefs=True):
        bbox = info.get("bbox")
        if bbox:
            clipped = fitz.Rect(bbox) & page_rect
            if not clipped.is_empty:
                image_area += clipped.width * clipped.height

    if (image_area / page_area) > SCANNED_IMAGE_AREA_THRESHOLD:
        return True

    drawing_area = 0.0
    for drawing in page.get_drawings():
        rect = drawing.get("rect")
        if rect:
            clipped = fitz.Rect(rect) & page_rect
            if not clipped.is_empty:
                drawing_area += clipped.width * clipped.height

    return (drawing_area / page_area) > SCANNED_DRAWING_AREA_THRESHOLD


def parse_pdf(
    file_path: Path,
    user_id: UUID,
    media_id: UUID,
    max_pages: int,
    visual_runner: VisualPageRunner,
    progress_cb: Callable[[int, int], None] | None = None,
) -> IngestionResult:
    """Parse PDF in 5-page batches, routing scanned pages and >=120px images to visual pipeline."""
    with file_path.open("rb") as fh:
        head = fh.read(1024)
    if b"%PDF-" not in head:
        raise ValueError("File does not have a valid PDF signature")

    blocks: list[IngestionBlock] = []
    warnings: list[str] = []

    doc = fitz.open(str(file_path))
    try:
        total_pages = max(1, doc.page_count)
        pages_to_process = min(doc.page_count, max_pages)
        truncated = doc.page_count > max_pages

        for batch_start in range(0, pages_to_process, PDF_BATCH_SIZE):
            batch_end = min(batch_start + PDF_BATCH_SIZE, pages_to_process)
            for page_idx in range(batch_start, batch_end):
                page = doc.load_page(page_idx)
                page_number = page_idx + 1
                page_w = float(page.rect.width)
                page_h = float(page.rect.height)

                raw_text = page.get_text("text").strip()
                char_count = len(raw_text)

                if _is_scanned_or_vector_page(page, char_count, raw_text=raw_text):
                    longest_pt = max(page_w, page_h, 1.0)
                    effective_dpi = max(72, min(150, int(MAX_PDF_RENDER_SIDE_PX * 72.0 / longest_pt)))
                    pix = page.get_pixmap(dpi=effective_dpi)
                    with Image.open(io.BytesIO(pix.tobytes("png"))) as pil_img:
                        rgb_img, _ = preprocess_image(pil_img)
                    page_blocks, warn = visual_runner.process_image(
                        image=rgb_img,
                        user_id=user_id,
                        media_id=media_id,
                        page_number=page_number,
                        start_block_index=0,
                    )
                    blocks.extend(page_blocks)
                    if warn:
                        warnings.append(warn)
                    continue

                # Native digital text blocks
                next_block_idx = 0
                raw_blocks = page.get_text("blocks")
                # Sort reading order: top-to-bottom, left-to-right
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
                    blocks.append(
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

                # Embedded images >= 120x120px
                seen_xrefs: set[int] = set()
                for img_info in page.get_images(full=True):
                    xref = int(img_info[0])
                    if xref in seen_xrefs:
                        continue
                    seen_xrefs.add(xref)
                    extracted = doc.extract_image(xref)
                    if not extracted:
                        continue
                    img_w = int(extracted.get("width", 0))
                    img_h = int(extracted.get("height", 0))
                    if img_w < MIN_EMBEDDED_IMAGE_PX or img_h < MIN_EMBEDDED_IMAGE_PX:
                        continue

                    img_bytes = extracted.get("image")
                    if not img_bytes:
                        continue

                    try:
                        with Image.open(io.BytesIO(img_bytes)) as pil_img:
                            rgb_img, _ = preprocess_image(pil_img)
                    except Exception:
                        logger.warning("Skipping unreadable embedded PDF image xref=%s", xref)
                        continue

                    img_rects = page.get_image_rects(xref)
                    parent_bbox = (
                        _normalize_bbox(img_rects[0], page_w, page_h) if img_rects else None
                    )
                    img_blocks, warn = visual_runner.process_image(
                        image=rgb_img,
                        user_id=user_id,
                        media_id=media_id,
                        page_number=page_number,
                        start_block_index=next_block_idx,
                        parent_bbox=parent_bbox,
                    )
                    blocks.extend(img_blocks)
                    next_block_idx += len(img_blocks)
                    if warn:
                        warnings.append(warn)

            if progress_cb is not None:
                progress_cb(batch_end, total_pages)
    finally:
        doc.close()

    full_markdown = "\n\n".join(b.contentMarkdown for b in blocks if b.contentMarkdown.strip())
    confs = [b.confidence for b in blocks if b.confidence is not None]
    avg_conf = sum(confs) / len(confs) if confs else None

    return IngestionResult(
        engine="hybrid-yolo-v1",
        totalPageCount=total_pages,
        processedPageCount=pages_to_process,
        truncated=truncated,
        partialWarning="; ".join(dict.fromkeys(warnings)) if warnings else None,
        averageConfidence=avg_conf,
        fullMarkdown=full_markdown,
        blocks=blocks,
    )
