"""Lightweight PIL + NumPy image preprocessing for classroom OCR (512MB RAM safe, zero OpenCV)."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

logger = logging.getLogger(__name__)

MAX_PREPROCESS_DIMENSION_PX = 1600
ANALYSIS_MAX_SIDE_PX = 800
SOFT_SHARPEN_BLUR_MIN = 40.0
SOFT_SHARPEN_BLUR_MAX = 100.0
_EXIF_ORIENTATION_TAG = 274


@dataclass(frozen=True)
class ImageQualityMetrics:
    width: int
    height: int
    blur_score: float
    glare_ratio: float
    mean_luma: float
    sharpened: bool
    exif_rotated: bool


def _to_rgb_white_bg(image: Image.Image) -> Image.Image:
    """Convert any image mode safely to RGB, compositing transparency onto white."""
    if image.mode == "RGB":
        return image
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[3])
        return background
    if image.mode.startswith("I;16"):
        arr = np.asarray(image, dtype=np.float32)
        scaled = np.clip(arr / 256.0, 0, 255).astype(np.uint8)
        return Image.fromarray(scaled, mode="L").convert("RGB")
    return image.convert("RGB")


def _compute_metrics(rgb_img: Image.Image) -> tuple[float, float, float]:
    """Compute (blur_score, glare_ratio, mean_luma) on a <=800px grayscale copy."""
    w, h = rgb_img.size
    if w < 3 or h < 3:
        return 0.0, 0.0, 0.0

    gray_img = rgb_img.convert("L")
    if max(w, h) > ANALYSIS_MAX_SIDE_PX:
        gray_img.thumbnail((ANALYSIS_MAX_SIDE_PX, ANALYSIS_MAX_SIDE_PX), Image.Resampling.BILINEAR)

    gray = np.asarray(gray_img, dtype=np.float32)
    gray_img.close()

    if gray.shape[0] < 3 or gray.shape[1] < 3:
        mean_luma = float(np.mean(gray))
        glare_ratio = float(np.mean(gray >= 250.0))
        del gray
        return 0.0, glare_ratio, mean_luma

    lap = (
        gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    blur_score = float(np.var(lap))
    glare_ratio = float(np.mean(gray >= 250.0))
    mean_luma = float(np.mean(gray))
    del lap, gray
    return blur_score, glare_ratio, mean_luma


def preprocess_image(
    image: Image.Image,
    max_dimension: int = MAX_PREPROCESS_DIMENSION_PX,
    exif_rotated: bool = False,
    sharpen_mode: str = "auto",
) -> tuple[Image.Image, ImageQualityMetrics]:
    """Normalize color/size and apply gentle conditional sharpening for VLM OCR."""
    mode = sharpen_mode.strip().lower()
    if mode not in ("auto", "on", "off"):
        raise ValueError(f"Unsupported sharpen_mode: {sharpen_mode!r}")

    rgb_img = _to_rgb_white_bg(image)
    if max(rgb_img.size) > max_dimension:
        rgb_img = rgb_img.copy()
        rgb_img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

    blur_score, glare_ratio, mean_luma = _compute_metrics(rgb_img)

    if mode == "on":
        should_sharpen = True
    elif mode == "off":
        should_sharpen = False
    else:
        should_sharpen = SOFT_SHARPEN_BLUR_MIN <= blur_score <= SOFT_SHARPEN_BLUR_MAX

    sharpened = False
    if should_sharpen:
        rgb_img = rgb_img.filter(ImageFilter.UnsharpMask(radius=1.0, percent=80, threshold=3))
        sharpened = True

    metrics = ImageQualityMetrics(
        width=rgb_img.width,
        height=rgb_img.height,
        blur_score=blur_score,
        glare_ratio=glare_ratio,
        mean_luma=mean_luma,
        sharpened=sharpened,
        exif_rotated=exif_rotated,
    )
    logger.info(
        "Preprocessed image %dx%d blur=%.1f glare=%.3f luma=%.1f sharpened=%s exif_rotated=%s",
        metrics.width,
        metrics.height,
        metrics.blur_score,
        metrics.glare_ratio,
        metrics.mean_luma,
        metrics.sharpened,
        metrics.exif_rotated,
    )
    return rgb_img, metrics


def open_and_preprocess_path(
    file_path: Path,
    max_dimension: int = MAX_PREPROCESS_DIMENSION_PX,
    sharpen_mode: str = "auto",
) -> tuple[Image.Image, ImageQualityMetrics]:
    """Open raw image file, apply EXIF orientation BEFORE RGB conversion, cap size, and preprocess."""
    with Image.open(file_path) as raw:
        exif_rotated = False
        try:
            exif = raw.getexif()
            orientation = exif.get(_EXIF_ORIENTATION_TAG, 1) if exif else 1
            if orientation != 1:
                raw = ImageOps.exif_transpose(raw)
                exif_rotated = True
        except Exception:
            exif_rotated = False

        if max(raw.size) > max_dimension:
            raw.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

        rgb = _to_rgb_white_bg(raw)
        if rgb is raw:
            rgb = raw.copy()

    return preprocess_image(
        rgb,
        max_dimension=max_dimension,
        exif_rotated=exif_rotated,
        sharpen_mode=sharpen_mode,
    )
