from __future__ import annotations

import io
import logging
from pathlib import Path
from typing import Callable
from uuid import UUID

import pptx
from PIL import Image
from pptx.enum.shapes import MSO_SHAPE_TYPE

from app.models import BlockType, IngestionBlock, IngestionResult
from app.parsers.pdf_parser import MIN_EMBEDDED_IMAGE_PX, VisualPageRunner
from app.parsers.zip_guard import validate_office_archive

logger = logging.getLogger(__name__)

ZIP_MAGIC = b"PK\x03\x04"


def _shape_bbox(shape, slide_width: int, slide_height: int) -> list[float]:
    sw = max(float(slide_width or 1), 1.0)
    sh = max(float(slide_height or 1), 1.0)
    x1 = float(getattr(shape, "left", 0) or 0) / sw
    y1 = float(getattr(shape, "top", 0) or 0) / sh
    x2 = (float(getattr(shape, "left", 0) or 0) + float(getattr(shape, "width", 0) or 0)) / sw
    y2 = (float(getattr(shape, "top", 0) or 0) + float(getattr(shape, "height", 0) or 0)) / sh
    return [
        max(0.0, min(1.0, x1)),
        max(0.0, min(1.0, y1)),
        max(0.0, min(1.0, x2)),
        max(0.0, min(1.0, y2)),
    ]


def _pptx_table_to_markdown(table) -> str:
    rows_md: list[str] = []
    for row_idx, row in enumerate(table.rows):
        cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
        rows_md.append("| " + " | ".join(cells) + " |")
        if row_idx == 0:
            rows_md.append("| " + " | ".join("---" for _ in cells) + " |")
    return "\n".join(rows_md)


def parse_pptx(
    file_path: Path,
    user_id: UUID,
    media_id: UUID,
    max_pages: int,
    visual_runner: VisualPageRunner,
    progress_cb: Callable[[int, int], None] | None = None,
) -> IngestionResult:
    """Safely validate and parse PPTX slides up to max_pages, routing >=120px images to visual pipeline."""
    with file_path.open("rb") as fh:
        header = fh.read(4)
    if not header.startswith(ZIP_MAGIC):
        raise ValueError("File is not a valid PPTX archive")

    validate_office_archive(file_path)

    prs = pptx.Presentation(str(file_path))
    total_slides = max(1, len(prs.slides))
    slides_to_process = min(len(prs.slides), max_pages)
    truncated = len(prs.slides) > max_pages

    slide_w = int(prs.slide_width or 1)
    slide_h = int(prs.slide_height or 1)

    blocks: list[IngestionBlock] = []
    warnings: list[str] = []

    for slide_idx in range(slides_to_process):
        slide = prs.slides[slide_idx]
        page_number = slide_idx + 1
        block_idx = 0

        sorted_shapes = sorted(
            slide.shapes,
            key=lambda s: (float(getattr(s, "top", 0) or 0), float(getattr(s, "left", 0) or 0)),
        )
        title_shape = slide.shapes.title if hasattr(slide.shapes, "title") else None

        for shape in sorted_shapes:
            bbox = _shape_bbox(shape, slide_w, slide_h)

            if shape.has_text_frame:
                text = shape.text_frame.text.strip()
                if text:
                    is_title = title_shape is not None and shape.shape_id == title_shape.shape_id
                    block_type: BlockType = "title" if is_title else "text"
                    md = f"## {text}" if (is_title and not text.startswith("#")) else text
                    blocks.append(
                        IngestionBlock(
                            pageNumber=page_number,
                            blockIndex=block_idx,
                            blockType=block_type,
                            bbox=bbox,
                            contentMarkdown=md,
                            ocrEngine="native-pptx",
                            confidence=1.0,
                            croppedStoragePath=None,
                        )
                    )
                    block_idx += 1

            if shape.has_table:
                md = _pptx_table_to_markdown(shape.table)
                if md.strip():
                    blocks.append(
                        IngestionBlock(
                            pageNumber=page_number,
                            blockIndex=block_idx,
                            blockType="table",
                            bbox=bbox,
                            contentMarkdown=md,
                            ocrEngine="native-pptx",
                            confidence=1.0,
                            croppedStoragePath=None,
                        )
                    )
                    block_idx += 1

            if shape.shape_type == MSO_SHAPE_TYPE.PICTURE or hasattr(shape, "image"):
                try:
                    blob = shape.image.blob
                    with Image.open(io.BytesIO(blob)) as pil_img:
                        w, h = pil_img.size
                        if w < MIN_EMBEDDED_IMAGE_PX or h < MIN_EMBEDDED_IMAGE_PX:
                            continue
                        rgb_img = pil_img.convert("RGB")
                except Exception:
                    continue

                img_blocks, warn = visual_runner.process_image(
                    image=rgb_img,
                    user_id=user_id,
                    media_id=media_id,
                    page_number=page_number,
                    start_block_index=block_idx,
                    parent_bbox=bbox,
                )
                blocks.extend(img_blocks)
                block_idx += len(img_blocks)
                if warn:
                    warnings.append(warn)

        if progress_cb is not None:
            progress_cb(page_number, total_slides)

    full_markdown = "\n\n".join(b.contentMarkdown for b in blocks if b.contentMarkdown.strip())
    confs = [b.confidence for b in blocks if b.confidence is not None]
    avg_conf = sum(confs) / len(confs) if confs else None

    return IngestionResult(
        engine="hybrid-yolo-v1",
        totalPageCount=total_slides,
        processedPageCount=slides_to_process,
        truncated=truncated,
        partialWarning="; ".join(dict.fromkeys(warnings)) if warnings else None,
        averageConfidence=avg_conf,
        fullMarkdown=full_markdown,
        blocks=blocks,
    )
