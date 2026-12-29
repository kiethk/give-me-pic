"""Helper CLI to download DocLayout-YOLO ONNX weights for full ML deployments."""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
from pathlib import Path
from urllib.request import Request, urlopen

DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "models" / "doclayout_yolo_docstructbench_imgsz1024.onnx"
DEFAULT_URL = (
    "https://huggingface.co/wybxc/DocLayout-YOLO-DocStructBench-onnx/resolve/main/"
    "doclayout_yolo_docstructbench_imgsz1024.onnx"
)


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Download DocLayout-YOLO ONNX model weights.")
    parser.add_argument("--url", default=DEFAULT_URL, help="Source URL for the ONNX weights.")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT), help="Destination .onnx path.")
    parser.add_argument("--sha256", default="", help="Optional expected SHA-256 hex digest.")
    args = parser.parse_args()

    dest = Path(args.output).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".tmp")

    print(f"Downloading {args.url} -> {dest}")
    req = Request(args.url, headers={"User-Agent": "give-me-pic-downloader/1.0"})
    try:
        with urlopen(req, timeout=120) as resp, tmp.open("wb") as out:
            total = 0
            for chunk in iter(lambda: resp.read(1024 * 256), b""):
                out.write(chunk)
                total += len(chunk)
    except Exception as exc:
        if tmp.exists():
            tmp.unlink()
        print(f"Download failed: {exc}", file=sys.stderr)
        return 1

    actual_sha = _sha256_file(tmp)
    print(f"Downloaded {total / (1024 * 1024):.1f} MB (sha256={actual_sha})")

    expected_sha = args.sha256.strip().lower()
    if expected_sha and actual_sha != expected_sha:
        tmp.unlink()
        print(
            f"SHA-256 mismatch! expected={expected_sha} actual={actual_sha}",
            file=sys.stderr,
        )
        return 1

    os.replace(tmp, dest)
    print(f"Saved model to: {dest}")
    print(f"Set environment variable:\n  YOLO_MODEL_PATH={dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
