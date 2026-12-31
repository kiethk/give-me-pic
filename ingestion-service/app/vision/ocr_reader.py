from __future__ import annotations

import logging
from typing import Any

import numpy as np
from PIL import Image, ImageOps

logger = logging.getLogger(__name__)


class PaddleOcrReader:
    """Lazy-loaded PaddleOCR (Vietnamese + Latin) reader returning (text, mean_confidence)."""

    def __init__(self, lang: str = "vi") -> None:
        self._lang = lang
        self._ocr: Any | None = None

    def _ensure_loaded(self) -> Any:
        if self._ocr is None:
            from paddleocr import PaddleOCR

            try:
                self._ocr = PaddleOCR(
                    lang=self._lang,
                    enable_mkldnn=False,
                    use_doc_orientation_classify=False,
                    use_doc_unwarping=False,
                    use_textline_orientation=False,
                )
            except (TypeError, ValueError):
                try:
                    self._ocr = PaddleOCR(lang=self._lang, enable_mkldnn=False)
                except (TypeError, ValueError):
                    try:
                        self._ocr = PaddleOCR(lang=self._lang)
                    except (TypeError, ValueError):
                        self._ocr = PaddleOCR(lang=self._lang, use_angle_cls=True, show_log=False)
        return self._ocr

    def read_text(self, image: Image.Image) -> tuple[str, float]:
        try:
            ocr = self._ensure_loaded()
        except Exception as exc:
            logger.warning("PaddleOCR unavailable: %s", exc)
            return "", 0.0

        # Expand white margin so DBNet doesn't clip edge glyphs on tight YOLO crops
        padded = ImageOps.expand(image.convert("RGB"), border=12, fill=(255, 255, 255))
        arr = np.asarray(padded)

        # Handle PaddleOCR v2 (ocr()) and v3 (predict()) interfaces cleanly
        lines: list[str] = []
        scores: list[float] = []

        try:
            if hasattr(ocr, "predict"):
                results = ocr.predict(arr)
                for res in results or []:
                    rec_texts = res.get("rec_texts", []) if isinstance(res, dict) else getattr(res, "rec_texts", [])
                    rec_scores = res.get("rec_scores", []) if isinstance(res, dict) else getattr(res, "rec_scores", [])
                    for txt, conf in zip(rec_texts or [], rec_scores or []):
                        cleaned = str(txt).strip()
                        if cleaned:
                            lines.append(cleaned)
                            scores.append(float(conf))
            else:
                results = ocr.ocr(arr, cls=True)
                for page_res in results or []:
                    for item in page_res or []:
                        if len(item) >= 2 and isinstance(item[1], (list, tuple)) and len(item[1]) >= 2:
                            cleaned = str(item[1][0]).strip()
                            if cleaned:
                                lines.append(cleaned)
                                scores.append(float(item[1][1]))
        except Exception as exc:
            logger.warning("PaddleOCR inference error: %s", exc)
            return "", 0.0

        if not lines:
            return "", 0.0
        mean_conf = sum(scores) / len(scores) if scores else 0.0
        return "\n".join(lines), max(0.0, min(1.0, mean_conf))
