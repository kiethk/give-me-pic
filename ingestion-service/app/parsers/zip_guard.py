from __future__ import annotations

import zipfile
from pathlib import Path, PurePosixPath

from lxml import etree

MAX_ZIP_UNCOMPRESSED_BYTES = 150 * 1024 * 1024  # 150 MB
MAX_ZIP_COMPRESSION_RATIO = 100.0
MAX_ZIP_ENTRIES = 2000


def _validate_entry_path(raw_name: str) -> None:
    normalized = raw_name.replace("\\", "/")
    if not normalized:
        raise ValueError("Empty archive entry path")
    if normalized.startswith("/") or raw_name.startswith("\\"):
        raise ValueError(f"Absolute path forbidden in archive: {raw_name}")
    # Reject Windows drive letters like C:foo
    first_part = normalized.split("/", 1)[0]
    if ":" in first_part:
        raise ValueError(f"Drive-prefixed path forbidden in archive: {raw_name}")
    if ".." in PurePosixPath(normalized).parts:
        raise ValueError(f"Path traversal ('..') forbidden in archive: {raw_name}")


def parse_xml_safe(xml_bytes: bytes) -> etree._Element:
    """Parse XML bytes with external entity resolution and network access disabled."""
    upper_head = xml_bytes[:4096].upper()
    if b"<!ENTITY" in upper_head or b"<!DOCTYPE" in upper_head:
        raise ValueError("XML DOCTYPE/ENTITY declarations are forbidden")

    parser = etree.XMLParser(
        resolve_entities=False,
        no_network=True,
        huge_tree=False,
    )
    try:
        return etree.fromstring(xml_bytes, parser=parser)
    except etree.XMLSyntaxError as exc:
        raise ValueError("Malformed XML payload in document") from exc


def validate_zip_archive(
    path: Path,
    max_uncompressed_bytes: int = MAX_ZIP_UNCOMPRESSED_BYTES,
    max_ratio: float = MAX_ZIP_COMPRESSION_RATIO,
    max_entries: int = MAX_ZIP_ENTRIES,
) -> None:
    """Validate ZIP metadata against Zip Slip and ZIP bomb thresholds before extraction."""
    try:
        with zipfile.ZipFile(path, "r") as zf:
            infos = zf.infolist()
            if len(infos) > max_entries:
                raise ValueError(
                    f"Archive has {len(infos)} entries, exceeding max_entries={max_entries}"
                )

            total_uncompressed = 0
            total_compressed = 0

            for info in infos:
                _validate_entry_path(info.filename)

                if info.file_size < 0 or info.compress_size < 0:
                    raise ValueError("Archive contains invalid negative entry size")

                total_uncompressed += info.file_size
                total_compressed += info.compress_size

                if total_uncompressed > max_uncompressed_bytes:
                    raise ValueError(
                        f"Archive uncompressed size exceeds {max_uncompressed_bytes} bytes"
                    )

                if info.file_size > 0:
                    if info.compress_size == 0:
                        raise ValueError("Suspicious zero compressed size for non-empty entry")
                    entry_ratio = info.file_size / info.compress_size
                    if entry_ratio > max_ratio:
                        raise ValueError(
                            f"Archive entry compression ratio {entry_ratio:.1f}:1 exceeds {max_ratio}:1"
                        )

            if total_uncompressed > 0:
                if total_compressed == 0:
                    raise ValueError("Archive total compressed size is zero")
                total_ratio = total_uncompressed / total_compressed
                if total_ratio > max_ratio:
                    raise ValueError(
                        f"Archive compression ratio {total_ratio:.1f}:1 exceeds {max_ratio}:1"
                    )
    except zipfile.BadZipFile as exc:
        raise ValueError("Invalid ZIP archive") from exc


def validate_office_archive(path: Path) -> None:
    """Run ZIP guard and verify internal XML/rels parts have no entity expansion."""
    validate_zip_archive(path)
    try:
        with zipfile.ZipFile(path, "r") as zf:
            for info in zf.infolist():
                lower = info.filename.lower()
                if lower.endswith(".xml") or lower.endswith(".rels"):
                    with zf.open(info, "r") as member:
                        xml_bytes = member.read()
                    parse_xml_safe(xml_bytes)
    except zipfile.BadZipFile as exc:
        raise ValueError("Invalid Office ZIP archive") from exc
