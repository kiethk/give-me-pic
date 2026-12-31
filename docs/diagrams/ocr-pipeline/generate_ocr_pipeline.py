"""Generate dual-language monochrome Draw.io (.drawio) and standalone SVG (.svg)
diagrams for the Give Me Pic Hybrid OCR Pipeline.

Rules enforced:
- Monochrome palette (#ffffff fill, #333333 stroke)
- Pure canvas only (no title, subtitle, legend, or footer inside canvas)
- Dual-language folders: vi/ and en/
- Orthogonal rounded connectors (r=8), pinned ports, zero crossings
"""

from __future__ import annotations

from html import escape
from pathlib import Path
from xml.etree import ElementTree as ET

OUT_DIR = Path(__file__).resolve().parent
VIEW_W = 1120
VIEW_H = 680

FILL = "#ffffff"
STROKE = "#333333"
TEXT_PRIMARY = "#1f2937"
TEXT_MUTED = "#4b5563"
FONT = "Inter, Segoe UI, Arial, sans-serif"


def _copy_for(lang: str) -> dict:
    if lang == "vi":
        return {
            "nodes": {
                "n_input": ("Tệp đầu vào", "JPG · PNG · PDF · DOCX · PPTX"),
                "d_native": ("Tài liệu số", "hóa sạch?"),
                "n_native": ("Native Parser (0 token)", "PyMuPDF · docx · pptx"),
                "n_preproc": ("Tiền xử lý (PIL + NumPy)", "EXIF · 1600px · Blur/Glare"),
                "n_yolo": ("DocLayout-YOLO (ONNX)", "NMS chéo lớp · Lọc nhiễu UI"),
                "d_local": ("Chữ rõ?", "Paddle ≥ 0.85"),
                "n_paddle": ("PaddleOCR Cục bộ", "0 token · 8px/12px pad"),
                "n_gemini": ("Gemini Vision LLM", "Batch ≤4 · Guard 1 ảnh gốc"),
                "n_output": ("Markdown + BBox + Blocks", "Chunking → Embedding (RAG)"),
            },
            "edges": {
                "e_in_dn": "",
                "e_dn_nat": "Có",
                "e_dn_pre": "Ảnh / Scan / Lỗi font",
                "e_pre_yolo": "",
                "e_yolo_dl": "Vùng hợp lệ",
                "e_dl_pad": "Có",
                "e_dl_gem": "Sơ đồ / Toán / Mờ / Tắt local",
                "e_nat_out": "Native",
                "e_gem_out": "Vision MD",
                "e_pad_out": "Text (0 token)",
            },
        }
    return {
        "nodes": {
            "n_input": ("Input File", "JPG · PNG · PDF · DOCX · PPTX"),
            "d_native": ("Clean Digital", "Document?"),
            "n_native": ("Native Parser (0 tokens)", "PyMuPDF · docx · pptx"),
            "n_preproc": ("Preprocess (PIL + NumPy)", "EXIF · 1600px · Blur/Glare"),
            "n_yolo": ("DocLayout-YOLO (ONNX)", "Cross-class NMS · UI Filter"),
            "d_local": ("Clear Text?", "Paddle ≥ 0.85"),
            "n_paddle": ("Local PaddleOCR", "0 tokens · 8px/12px pad"),
            "n_gemini": ("Gemini Vision LLM", "Batch ≤4 · Full-image Guard"),
            "n_output": ("Markdown + BBox + Blocks", "Chunking → Embedding (RAG)"),
        },
        "edges": {
            "e_in_dn": "",
            "e_dn_nat": "Yes",
            "e_dn_pre": "Image / Scan / Bad Font",
            "e_pre_yolo": "",
            "e_yolo_dl": "Valid Regions",
            "e_dl_pad": "Yes",
            "e_dl_gem": "Figure / Math / Low Conf",
            "e_nat_out": "Native",
            "e_gem_out": "Vision MD",
            "e_pad_out": "Text (0 tokens)",
        },
    }


NODES = [
    # (id, kind, x, y, w, h, stroke_width)
    ("n_input", "rect", 40, 56, 180, 64, 1.5),
    ("d_native", "diamond", 296, 40, 176, 96, 1.5),
    ("n_native", "rect", 560, 56, 220, 64, 1.5),
    ("n_preproc", "rect", 296, 216, 176, 72, 1.5),
    ("n_yolo", "rect", 560, 216, 220, 72, 1.5),
    ("d_local", "diamond", 582, 360, 176, 96, 1.5),
    ("n_paddle", "rect", 284, 376, 200, 64, 1.5),
    ("n_gemini", "rect", 552, 528, 236, 72, 1.5),
    ("n_output", "rect", 868, 296, 200, 80, 2.2),
]

# (id, src, dst, exitX, exitY, entryX, entryY, waypoints, label_pos (lx, ly, anchor))
EDGES = [
    ("e_in_dn", "n_input", "d_native", 1.0, 0.5, 0.0, 0.5, [], None),
    ("e_dn_nat", "d_native", "n_native", 1.0, 0.5, 0.0, 0.5, [], (516, 78, "middle")),
    ("e_dn_pre", "d_native", "n_preproc", 0.5, 1.0, 0.5, 0.0, [], (396, 176, "start")),
    ("e_pre_yolo", "n_preproc", "n_yolo", 1.0, 0.5, 0.0, 0.5, [], None),
    ("e_yolo_dl", "n_yolo", "d_local", 0.5, 1.0, 0.5, 0.0, [], (682, 324, "start")),
    ("e_dl_pad", "d_local", "n_paddle", 0.0, 0.5, 1.0, 0.5, [], (533, 398, "middle")),
    ("e_dl_gem", "d_local", "n_gemini", 0.5, 1.0, 0.5, 0.0, [], (682, 492, "start")),
    ("e_nat_out", "n_native", "n_output", 1.0, 0.5, 0.5, 0.0, [(968, 88)], (874, 78, "middle")),
    ("e_gem_out", "n_gemini", "n_output", 1.0, 0.5, 0.38, 1.0, [(944, 564)], (866, 554, "middle")),
    (
        "e_pad_out",
        "n_paddle",
        "n_output",
        0.5,
        1.0,
        0.62,
        1.0,
        [(384, 636), (992, 636)],
        (688, 626, "middle"),
    ),
]


def _rounded_orthogonal_path(pts: list[tuple[float, float]], r: float = 8.0) -> str:
    if len(pts) < 2:
        return ""
    d = [f"M {pts[0][0]:.1f} {pts[0][1]:.1f}"]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = pts[i - 1], pts[i], pts[i + 1]
        v1x, v1y = p1[0] - p0[0], p1[1] - p0[1]
        v2x, v2y = p2[0] - p1[0], p2[1] - p1[1]
        len1 = (v1x**2 + v1y**2) ** 0.5
        len2 = (v2x**2 + v2y**2) ** 0.5
        if len1 == 0 or len2 == 0:
            continue
        cr = min(r, len1 / 2.0, len2 / 2.0)
        sx = p1[0] - (v1x / len1) * cr
        sy = p1[1] - (v1y / len1) * cr
        ex = p1[0] + (v2x / len2) * cr
        ey = p1[1] + (v2y / len2) * cr
        d.append(f"L {sx:.1f} {sy:.1f}")
        d.append(f"Q {p1[0]:.1f} {p1[1]:.1f} {ex:.1f} {ey:.1f}")
    d.append(f"L {pts[-1][0]:.1f} {pts[-1][1]:.1f}")
    return " ".join(d)


def _build_svg(lang: str) -> str:
    copy = _copy_for(lang)
    node_map = {n[0]: n for n in NODES}

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{VIEW_W}" height="{VIEW_H}" viewBox="0 0 {VIEW_W} {VIEW_H}" font-family="{FONT}">',
        "  <defs>",
        '    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">',
        f'      <path d="M 0 1 L 10 5 L 0 9 z" fill="{STROKE}" />',
        "    </marker>",
        "  </defs>",
        f'  <rect x="0" y="0" width="{VIEW_W}" height="{VIEW_H}" fill="{FILL}" />',
    ]

    # Connectors first (behind nodes)
    for eid, src, dst, ex, ey, enx, eny, waypoints, _ in EDGES:
        _, _, sx, sy, sw, sh, _ = node_map[src]
        _, _, dx, dy, dw, dh, _ = node_map[dst]
        p_start = (sx + sw * ex, sy + sh * ey)
        p_end = (dx + dw * enx, dy + dh * eny)
        pts = [p_start, *waypoints, p_end]
        path_d = _rounded_orthogonal_path(pts, r=8.0)
        lines.append(
            f'  <path id="{eid}" d="{path_d}" fill="none" stroke="{STROKE}" stroke-width="1.4" stroke-linejoin="round" marker-end="url(#arrow)" />'
        )

    # Nodes
    for nid, kind, x, y, w, h, sw in NODES:
        title, sub = copy["nodes"][nid]
        cx = x + w / 2.0
        cy = y + h / 2.0
        if kind == "rect":
            lines.append(
                f'  <rect id="{nid}" x="{x}" y="{y}" width="{w}" height="{h}" rx="8" ry="8" fill="{FILL}" stroke="{STROKE}" stroke-width="{sw}" />'
            )
            lines.append(
                f'  <text x="{cx}" y="{cy - 6}" text-anchor="middle" font-size="13" font-weight="600" fill="{TEXT_PRIMARY}">{escape(title)}</text>'
            )
            lines.append(
                f'  <text x="{cx}" y="{cy + 14}" text-anchor="middle" font-size="11" font-weight="400" fill="{TEXT_MUTED}">{escape(sub)}</text>'
            )
        else:
            pts = f"{cx},{y} {x + w},{cy} {cx},{y + h} {x},{cy}"
            lines.append(
                f'  <polygon id="{nid}" points="{pts}" fill="{FILL}" stroke="{STROKE}" stroke-width="{sw}" stroke-linejoin="round" />'
            )
            lines.append(
                f'  <text x="{cx}" y="{cy - 4}" text-anchor="middle" font-size="12" font-weight="600" fill="{TEXT_PRIMARY}">{escape(title)}</text>'
            )
            lines.append(
                f'  <text x="{cx}" y="{cy + 13}" text-anchor="middle" font-size="11" font-weight="400" fill="{TEXT_MUTED}">{escape(sub)}</text>'
            )

    # Edge labels (with opaque white masks)
    for eid, *_rest, label_pos in EDGES:
        label = copy["edges"][eid]
        if not label or label_pos is None:
            continue
        lx, ly, anchor = label_pos
        approx_w = max(28, int(len(label) * 6.5) + 12)
        if anchor == "middle":
            rx = lx - approx_w / 2.0
        elif anchor == "start":
            rx = lx - 4
        else:
            rx = lx - approx_w + 4
        lines.append(
            f'  <rect x="{rx:.1f}" y="{ly - 11:.1f}" width="{approx_w}" height="17" rx="2" fill="{FILL}" />'
        )
        lines.append(
            f'  <text x="{lx}" y="{ly + 1}" text-anchor="{anchor}" font-size="10.5" font-weight="500" fill="{TEXT_PRIMARY}">{escape(label)}</text>'
        )

    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def _build_drawio(lang: str) -> str:
    copy = _copy_for(lang)
    mxfile = ET.Element("mxfile", {"host": "app.diagrams.net", "type": "device"})
    diagram = ET.SubElement(mxfile, "diagram", {"id": f"ocr-pipeline-{lang}", "name": "OCR Pipeline"})
    model = ET.SubElement(
        diagram,
        "mxGraphModel",
        {
            "dx": str(VIEW_W),
            "dy": str(VIEW_H),
            "grid": "1",
            "gridSize": "8",
            "guides": "1",
            "tooltips": "1",
            "connect": "1",
            "arrows": "1",
            "fold": "1",
            "page": "1",
            "pageScale": "1",
            "pageWidth": str(VIEW_W),
            "pageHeight": str(VIEW_H),
            "background": FILL,
            "math": "0",
            "shadow": "0",
        },
    )
    root = ET.SubElement(model, "root")
    ET.SubElement(root, "mxCell", {"id": "0"})
    ET.SubElement(root, "mxCell", {"id": "1", "parent": "0"})

    for nid, kind, x, y, w, h, sw in NODES:
        title, sub = copy["nodes"][nid]
        if kind == "rect":
            value = (
                f"<b>{escape(title)}</b><br/>"
                f"<span style='font-size:11px;color:{TEXT_MUTED}'>{escape(sub)}</span>"
            )
            style = (
                f"rounded=1;arcSize=12;whiteSpace=wrap;html=1;"
                f"fillColor={FILL};strokeColor={STROKE};strokeWidth={sw};"
                f"fontColor={TEXT_PRIMARY};fontFamily=Inter;fontSize=12;align=center;verticalAlign=middle;"
            )
        else:
            value = (
                f"<b>{escape(title)}</b><br/>"
                f"<span style='font-size:11px;color:{TEXT_MUTED}'>{escape(sub)}</span>"
            )
            style = (
                f"rhombus;whiteSpace=wrap;html=1;"
                f"fillColor={FILL};strokeColor={STROKE};strokeWidth={sw};"
                f"fontColor={TEXT_PRIMARY};fontFamily=Inter;fontSize=11;align=center;verticalAlign=middle;"
            )
        cell = ET.SubElement(
            root,
            "mxCell",
            {"id": nid, "value": value, "style": style, "vertex": "1", "parent": "1"},
        )
        ET.SubElement(
            cell,
            "mxGeometry",
            {"x": str(x), "y": str(y), "width": str(w), "height": str(h), "as": "geometry"},
        )

    for eid, src, dst, ex, ey, enx, eny, waypoints, _ in EDGES:
        label = copy["edges"][eid]
        style = (
            f"edgeStyle=orthogonalEdgeStyle;rounded=1;arcSize=16;orthogonalLoop=1;jettySize=auto;html=1;"
            f"strokeColor={STROKE};strokeWidth=1.4;endArrow=block;endFill=1;endSize=6;"
            f"exitX={ex};exitY={ey};exitDx=0;exitDy=0;"
            f"entryX={enx};entryY={eny};entryDx=0;entryDy=0;"
            f"fontColor={TEXT_PRIMARY};fontFamily=Inter;fontSize=10;labelBackgroundColor={FILL};"
        )
        cell = ET.SubElement(
            root,
            "mxCell",
            {
                "id": eid,
                "value": label,
                "style": style,
                "edge": "1",
                "parent": "1",
                "source": src,
                "target": dst,
            },
        )
        geom = ET.SubElement(cell, "mxGeometry", {"relative": "1", "as": "geometry"})
        if waypoints:
            arr = ET.SubElement(geom, "Array", {"as": "points"})
            for wx, wy in waypoints:
                ET.SubElement(arr, "mxPoint", {"x": str(wx), "y": str(wy)})

    ET.indent(mxfile, space="  ")
    return ET.tostring(mxfile, encoding="unicode", xml_declaration=True) + "\n"


def main() -> None:
    for lang in ("vi", "en"):
        lang_dir = OUT_DIR / lang
        lang_dir.mkdir(parents=True, exist_ok=True)
        (lang_dir / "ocr-pipeline.svg").write_text(_build_svg(lang), encoding="utf-8")
        (lang_dir / "ocr-pipeline.drawio").write_text(_build_drawio(lang), encoding="utf-8")
        print(f"Generated {lang}/ocr-pipeline.drawio and {lang}/ocr-pipeline.svg")


if __name__ == "__main__":
    main()
