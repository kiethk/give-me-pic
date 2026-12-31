from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from app.models import BlockType

logger = logging.getLogger(__name__)

# DocLayout-YOLO DocStructBench class index mapping
DOCSTRUCT_CLASS_MAP: dict[int, BlockType] = {
    0: "title",
    1: "text",
    2: "caption",
    3: "figure",
    4: "caption",
    5: "table",
    6: "caption",
    7: "caption",
    8: "equation",
    9: "caption",
}


@dataclass
class DetectedRegion:
    block_type: BlockType
    bbox: list[float]  # [x1, y1, x2, y2] normalized 0.0..1.0
    confidence: float


def sort_reading_order(regions: list[DetectedRegion]) -> list[DetectedRegion]:
    """Sort regions in 2-column-aware reading order (top-to-bottom, left column before right)."""
    if len(regions) <= 1:
        return list(regions)

    # Split vertical flow at full-width spanning elements (headers, banners, wide figures)
    wide_indices = [
        idx
        for idx, reg in enumerate(regions)
        if (reg.bbox[2] - reg.bbox[0]) > 0.58
    ]

    if not wide_indices:
        return _sort_band(regions)

    sorted_wide = sorted(
        (regions[i] for i in wide_indices),
        key=lambda r: (r.bbox[1], r.bbox[0]),
    )
    narrow = [r for idx, r in enumerate(regions) if idx not in set(wide_indices)]

    ordered: list[DetectedRegion] = []
    remaining_narrow = list(narrow)

    for wide in sorted_wide:
        wide_y_mid = (wide.bbox[1] + wide.bbox[3]) / 2.0
        above = [r for r in remaining_narrow if ((r.bbox[1] + r.bbox[3]) / 2.0) < wide_y_mid]
        remaining_narrow = [
            r for r in remaining_narrow if ((r.bbox[1] + r.bbox[3]) / 2.0) >= wide_y_mid
        ]
        ordered.extend(_sort_band(above))
        ordered.append(wide)

    ordered.extend(_sort_band(remaining_narrow))
    return ordered


def _sort_band(band: list[DetectedRegion]) -> list[DetectedRegion]:
    if len(band) <= 1:
        return list(band)
    left = [r for r in band if ((r.bbox[0] + r.bbox[2]) / 2.0) < 0.50 and r.bbox[2] <= 0.58]
    right = [r for r in band if r not in left]
    left.sort(key=lambda r: (r.bbox[1], r.bbox[0]))
    right.sort(key=lambda r: (r.bbox[1], r.bbox[0]))
    # If there is no true two-column split (all in one side or overlapping), sort simply by y then x
    if not left or not right:
        return sorted(band, key=lambda r: (round(r.bbox[1], 2), r.bbox[0]))
    return left + right


class DocLayoutDetector:
    """ONNX Runtime wrapper for DocLayout-YOLO layout detection."""

    def __init__(
        self,
        model_path: str = "",
        conf_threshold: float = 0.35,
        iou_threshold: float = 0.45,
        input_size: int = 1024,
    ) -> None:
        self._model_path = model_path.strip()
        self._conf_threshold = conf_threshold
        self._iou_threshold = iou_threshold
        self._input_size = input_size
        self._session: Any | None = None

        if self._model_path and Path(self._model_path).is_file():
            try:
                import onnxruntime as ort

                self._session = ort.InferenceSession(
                    self._model_path,
                    providers=["CPUExecutionProvider"],
                )
            except Exception as exc:
                logger.warning("Failed to load DocLayout-YOLO ONNX model %s: %s", self._model_path, exc)

    @property
    def is_loaded(self) -> bool:
        return self._session is not None

    def detect(self, image: Image.Image) -> list[DetectedRegion]:
        if self._session is None:
            return []

        orig_w, orig_h = image.size
        if orig_w <= 0 or orig_h <= 0:
            return []

        scale = min(self._input_size / orig_w, self._input_size / orig_h)
        new_w = int(round(orig_w * scale))
        new_h = int(round(orig_h * scale))
        resized = image.convert("RGB").resize((new_w, new_h), Image.Resampling.BILINEAR)

        canvas = Image.new("RGB", (self._input_size, self._input_size), (114, 114, 114))
        pad_x = (self._input_size - new_w) // 2
        pad_y = (self._input_size - new_h) // 2
        canvas.paste(resized, (pad_x, pad_y))

        arr = np.asarray(canvas, dtype=np.float32) / 255.0
        arr = np.transpose(arr, (2, 0, 1))[None, ...]

        input_name = self._session.get_inputs()[0].name
        outputs = self._session.run(None, {input_name: arr})
        preds = np.asarray(outputs[0])

        regions = self._parse_predictions(preds, orig_w, orig_h, scale, pad_x, pad_y)
        return sort_reading_order(regions)

    def _parse_predictions(
        self,
        preds: np.ndarray,
        orig_w: int,
        orig_h: int,
        scale: float,
        pad_x: int,
        pad_y: int,
    ) -> list[DetectedRegion]:
        # Handle both [1, N, 6] (post-NMS) and [1, 4+C, N] (raw YOLO) shapes
        if preds.ndim == 3 and preds.shape[0] == 1:
            preds = preds[0]

        candidates: list[DetectedRegion] = []
        if preds.ndim == 2 and preds.shape[1] == 6:
            # Format: [x1, y1, x2, y2, score, class_id]
            for row in preds:
                score = float(row[4])
                if score < self._conf_threshold:
                    continue
                cls_id = int(row[5])
                block_type = DOCSTRUCT_CLASS_MAP.get(cls_id, "text")
                x1 = max(0.0, min(1.0, ((float(row[0]) - pad_x) / scale) / orig_w))
                y1 = max(0.0, min(1.0, ((float(row[1]) - pad_y) / scale) / orig_h))
                x2 = max(0.0, min(1.0, ((float(row[2]) - pad_x) / scale) / orig_w))
                y2 = max(0.0, min(1.0, ((float(row[3]) - pad_y) / scale) / orig_h))
                if x2 > x1 and y2 > y1:
                    candidates.append(DetectedRegion(block_type=block_type, bbox=[x1, y1, x2, y2], confidence=score))
            return _nms(candidates, self._iou_threshold)

        if preds.ndim == 2 and preds.shape[0] >= 5 and preds.shape[0] < preds.shape[1]:
            # Transpose [4+C, N] -> [N, 4+C]
            preds = preds.T

        if preds.ndim == 2 and preds.shape[1] >= 5:
            boxes_cxcywh = preds[:, :4]
            class_scores = preds[:, 4:]
            cls_ids = np.argmax(class_scores, axis=1)
            scores = class_scores[np.arange(len(preds)), cls_ids]
            mask = scores >= self._conf_threshold
            for box, cls_id, score in zip(boxes_cxcywh[mask], cls_ids[mask], scores[mask]):
                cx, cy, bw, bh = [float(v) for v in box]
                x1 = max(0.0, min(1.0, ((cx - bw / 2.0 - pad_x) / scale) / orig_w))
                y1 = max(0.0, min(1.0, ((cy - bh / 2.0 - pad_y) / scale) / orig_h))
                x2 = max(0.0, min(1.0, ((cx + bw / 2.0 - pad_x) / scale) / orig_w))
                y2 = max(0.0, min(1.0, ((cy + bh / 2.0 - pad_y) / scale) / orig_h))
                if x2 > x1 and y2 > y1:
                    block_type = DOCSTRUCT_CLASS_MAP.get(int(cls_id), "text")
                    candidates.append(
                        DetectedRegion(block_type=block_type, bbox=[x1, y1, x2, y2], confidence=float(score))
                    )
        return _nms(candidates, self._iou_threshold)


def _iou(a: list[float], b: list[float]) -> float:
    ix1 = max(a[0], b[0])
    iy1 = max(a[1], b[1])
    ix2 = min(a[2], b[2])
    iy2 = min(a[3], b[3])
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0.0 else 0.0


def _nms(regions: list[DetectedRegion], iou_threshold: float) -> list[DetectedRegion]:
    ranked = sorted(regions, key=lambda r: r.confidence, reverse=True)
    kept: list[DetectedRegion] = []
    for reg in ranked:
        if all(_iou(reg.bbox, k.bbox) < iou_threshold for k in kept):
            kept.append(reg)
    return kept
