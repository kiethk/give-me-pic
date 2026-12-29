from __future__ import annotations

import io
import logging
import math
from pathlib import Path
from typing import Callable
from uuid import UUID

import docx
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image

from app.models import BlockType, IngestionBlock, IngestionResult
from app.parsers.pdf_parser import MIN_EMBEDDED_IMAGE_PX, VisualPageRunner
from app.parsers.zip_guard import validate_office_archive

logger = logging.getLogger(__name__)

WORDS_PER_PAGE_PROXY = 500
ZIP_MAGIC = b"PK\x03\x04"


def _table_to_markdown(table: Table) -> str:
    rows_md: list[str] = []
    for row_idx, row in enumerate(table.rows):
        cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
        rows_md.append("| " + " | ".join(cells) + " |")
        if row_idx == 0:
            rows_md.append("| " + " | ".join("---" for _ in cells) + " |")
    return "\n".join(rows_md)


def _iter_body_items(doc: docx.Document):
    body = doc.element.body
    for child in body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, doc)
        elif isinstance(child, CT_Tbl):
            yield Table(child, doc)


def parse_docx(
    file_path: Path,
    user_id: UUID,
    media_id: UUID,
    max_words: int,
    visual_runner: VisualPageRunner,
    progress_cb: Callable[[int, int], None] | None = None,
) -> IngestionResult:
    """Safely validate and parse DOCX up to max_words, computing ceil(words/500) page proxy."""
    with file_path.open("rb") as fh:
        header = fh.read(4)
    if not header.startswith(ZIP_MAGIC):
        raise ValueError("File is not a valid DOCX archive")

    validate_office_archive(file_path)

    doc = docx.Document(str(file_path))

    raw_items: list[tuple[BlockType, str]] = []
    total_words = 0

    for item in _iter_body_items(doc):
        if isinstance(item, Paragraph):
            text = item.text.strip()
            if not text:
                continue
            style_name = (item.style.name or "").lower() if item.style else ""
            block_type: BlockType = "title" if "heading" in style_name or "title" in style_name else "text"
            if block_type == "title" and not text.startswith("#"):
                md = f"## {text}"
            else:
                md = text
            raw_items.append((block_type, md))
            total_words += len(text.split())
        elif isinstance(item, Table):
            md = _table_to_markdown(item)
            plain_words = sum(len(cell.text.split()) for row in item.rows for cell in row.cells)
            if md.strip():
                raw_items.append(("table", md))
                total_words += plain_words

    total_page_count = max(1, math.ceil(total_words / WORDS_PER_PAGE_PROXY))
    truncated = total_words > max_words

    blocks: list[IngestionBlock] = []
    processed_words = 0
    block_idx = 0

    for block_type, md in raw_items:
        if processed_words >= max_words:
            break
        words = md.split()
        # Exclude markdown heading prefix '#' or '|' tokens? Count actual words cleanly:
        plain_word_list = [w for w in words if w not in ("#", "##", "###", "|", "---")]
        item_word_count = len(plain_word_list)

        if processed_words + item_word_count <= max_words:
            chosen_md = md
            processed_words += item_word_count
        else:
            remaining = max_words - processed_words
            if remaining <= 0:
                break
            chosen_md = " ".join(plain_word_list[:remaining])
            processed_words += remaining

        page_num = max(1, math.ceil(max(processed_words, 1) / WORDS_PER_PAGE_PROXY))
        blocks.append(
            IngestionBlock(
                pageNumber=page_num,
                blockIndex=block_idx,
                blockType=block_type,
                bbox=[0.0, 0.0, 1.0, 1.0],
                contentMarkdown=chosen_md,
                ocrEngine="native-docx",
                confidence=1.0,
                croppedStoragePath=None,
            )
        )
        block_idx += 1

    processed_page_count = (
        max(1, math.ceil(processed_words / WORDS_PER_PAGE_PROXY)) if processed_words > 0 else 1
    )
    processed_page_count = min(processed_page_count, total_page_count)

    # Embedded images >= 120x120px
    warnings: list[str] = []
    seen_parts: set[str] = set()
    for rel in doc.part.rels.values():
        if "image" not in rel.reltype:
            continue
        part_name = str(rel.target_ref)
        if part_name in seen_parts:
            continue
        seen_parts.add(part_name)
        try:
            blob = rel.target_part.blob
            with Image.open(io.BytesIO(blob)) as pil_img:
                w, h = pil_img.size
                if w < MIN_EMBEDDED_IMAGE_PX or h < MIN_EMBEDDED_IMAGE_PX:
                    continue
                rgb_img = pil_img.convert("RGB")
        except Exception:
            logger.warning("Skipping unreadable embedded DOCX image %s", part_name)
            continue

        img_blocks, warn = visual_runner.process_image(
            image=rgb_img,
            user_id=user_id,
            media_id=media_id,
            page_number=processed_page_count,
            start_block_index=block_idx,
        )
        blocks.extend(img_blocks)
        block_idx += len(img_blocks)
        if warn:
            warnings.append(warn)

    if progress_cb is not None:
        progress_cb(processed_page_count, total_page_count)

    full_markdown = "\n\n".join(b.contentMarkdown for b in blocks if b.contentMarkdown.strip())
    confs = [b.confidence for b in blocks if b.confidence is not None]
    avg_conf = sum(confs) / len(confs) if confs else None

    return IngestionResult(
        engine="hybrid-yolo-v1",
        totalPageCount=total_page_count,
        processedPageCount=processed_page_count,
        truncated=truncated,
        partialWarning="; ".join(dict.fromkeys(warnings)) if warnings else None,
        averageConfidence=avg_conf,
        fullMarkdown=full_markdown,
        blocks=blocks,
    )
