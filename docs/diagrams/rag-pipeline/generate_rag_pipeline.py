"""Generate dual-language monochrome Draw.io (.drawio) and standalone SVG (.svg)
diagrams for the Give Me Pic Batch 2 Hybrid RAG Pipeline.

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
VIEW_W = 1180
VIEW_H = 620

FILL = "#ffffff"
STROKE = "#333333"
TEXT_PRIMARY = "#1f2937"
TEXT_MUTED = "#4b5563"
FONT = "Inter, Segoe UI, Arial, sans-serif"


def _copy_for(lang: str) -> dict:
    if lang == "vi":
        return {
            "nodes": {
                "n_query": ("Câu hỏi người dùng", "question · sessionId · subjectId"),
                "d_turn": ("Có lịch sử", "hội thoại?"),
                "n_rewrite": ("Query Rewrite (LLM)", "6 tin gần nhất · Fail-open"),
                "n_effective": ("Truy vấn chuẩn hóa", "effectiveQuery (gốc / rewrite)"),
                "n_embed": ("Vector Search (pgvector)", "gemini-embedding-001 · Top-20"),
                "n_fts": ("Keyword FTS (GIN Index)", "tsquery('simple') OR · Top-20"),
                "n_rrf": ("Hợp nhất RRF & Lọc Top-K", "k=60 · dist ≤ 0.72 | FTS ≤ 0.80"),
                "n_llm": ("Gemini Chat LLM (SSE)", "History + <document_content>"),
                "n_output": ("Câu trả lời + Citations", "chat_messages · BBox · Trang"),
            },
            "edges": {
                "e_q_dt": "",
                "e_dt_rw": "Lượt 2+",
                "e_dt_eff": "Lượt 1 (0 LLM)",
                "e_rw_eff": "Đã viết lại",
                "e_eff_emb": "",
                "e_eff_fts": "",
                "e_emb_rrf": "Cosine dist",
                "e_fts_rrf": "ts_rank + dist",
                "e_rrf_llm": "Top-K Chunks",
                "e_llm_out": "SSE + Lưu DB",
            },
        }
    return {
        "nodes": {
            "n_query": ("User Question", "question · sessionId · subjectId"),
            "d_turn": ("Has Chat", "History?"),
            "n_rewrite": ("Query Rewrite (LLM)", "Last 6 msgs · Fail-open"),
            "n_effective": ("Normalized Query", "effectiveQuery (raw / rewritten)"),
            "n_embed": ("Vector Search (pgvector)", "gemini-embedding-001 · Top-20"),
            "n_fts": ("Keyword FTS (GIN Index)", "tsquery('simple') OR · Top-20"),
            "n_rrf": ("RRF Fusion & Top-K Filter", "k=60 · dist ≤ 0.72 | FTS ≤ 0.80"),
            "n_llm": ("Gemini Chat LLM (SSE)", "History + <document_content>"),
            "n_output": ("Answer + Citations", "chat_messages · BBox · Page"),
        },
        "edges": {
            "e_q_dt": "",
            "e_dt_rw": "Turn 2+",
            "e_dt_eff": "Turn 1 (0 LLM)",
            "e_rw_eff": "Rewritten",
            "e_eff_emb": "",
            "e_eff_fts": "",
            "e_emb_rrf": "Cosine dist",
            "e_fts_rrf": "ts_rank + dist",
            "e_rrf_llm": "Top-K Chunks",
            "e_llm_out": "SSE + Persist",
        },
    }


NODES = [
    # (id, kind, x, y, w, h, stroke_width)
    ("n_query", "rect", 40, 56, 184, 64, 1.5),
    ("d_turn", "diamond", 296, 40, 176, 96, 1.5),
    ("n_rewrite", "rect", 564, 56, 224, 64, 1.5),
    ("n_effective", "rect", 420, 200, 232, 64, 1.5),
    ("n_embed", "rect", 200, 336, 232, 72, 1.5),
    ("n_fts", "rect", 620, 336, 232, 72, 1.5),
    ("n_rrf", "rect", 410, 492, 252, 72, 1.5),
    ("n_llm", "rect", 916, 200, 224, 80, 1.5),
    ("n_output", "rect", 916, 488, 224, 80, 2.2),
]

# (id, src, dst, exitX, exitY, entryX, entryY, waypoints, label_pos (lx, ly, anchor))
EDGES = [
    ("e_q_dt", "n_query", "d_turn", 1.0, 0.5, 0.0, 0.5, [], None),
    ("e_dt_rw", "d_turn", "n_rewrite", 1.0, 0.5, 0.0, 0.5, [], (518, 78, "middle")),
    (
        "e_dt_eff",
        "d_turn",
        "n_effective",
        0.5,
        1.0,
        0.28,
        0.0,
        [(384, 172), (484, 172)],
        (372, 162, "end"),
    ),
    (
        "e_rw_eff",
        "n_rewrite",
        "n_effective",
        0.5,
        1.0,
        0.72,
        0.0,
        [(676, 172), (588, 172)],
        (688, 162, "start"),
    ),
    (
        "e_eff_emb",
        "n_effective",
        "n_embed",
        0.28,
        1.0,
        0.5,
        0.0,
        [(484, 300), (316, 300)],
        None,
    ),
    (
        "e_eff_fts",
        "n_effective",
        "n_fts",
        0.72,
        1.0,
        0.5,
        0.0,
        [(588, 300), (736, 300)],
        None,
    ),
    (
        "e_emb_rrf",
        "n_embed",
        "n_rrf",
        0.5,
        1.0,
        0.29,
        0.0,
        [(316, 448), (484, 448)],
        (400, 438, "middle"),
    ),
    (
        "e_fts_rrf",
        "n_fts",
        "n_rrf",
        0.5,
        1.0,
        0.71,
        0.0,
        [(736, 448), (588, 448)],
        (662, 438, "middle"),
    ),
    (
        "e_rrf_llm",
        "n_rrf",
        "n_llm",
        1.0,
        0.5,
        0.0,
        0.5,
        [(880, 528), (880, 240)],
        (771, 518, "middle"),
    ),
    (
        "e_llm_out",
        "n_llm",
        "n_output",
        0.5,
        1.0,
        0.5,
        0.0,
        [],
        (1040, 384, "start"),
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
    diagram = ET.SubElement(mxfile, "diagram", {"id": f"rag-pipeline-{lang}", "name": "RAG Pipeline"})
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
        value = (
            f"<b>{escape(title)}</b><br/>"
            f"<span style='font-size:11px;color:{TEXT_MUTED}'>{escape(sub)}</span>"
        )
        if kind == "rect":
            style = (
                f"rounded=1;arcSize=12;whiteSpace=wrap;html=1;"
                f"fillColor={FILL};strokeColor={STROKE};strokeWidth={sw};"
                f"fontColor={TEXT_PRIMARY};fontFamily=Inter;fontSize=12;align=center;verticalAlign=middle;"
            )
        else:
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
        (lang_dir / "rag-pipeline.svg").write_text(_build_svg(lang), encoding="utf-8")
        (lang_dir / "rag-pipeline.drawio").write_text(_build_drawio(lang), encoding="utf-8")
        print(f"Generated {lang}/rag-pipeline.drawio and {lang}/rag-pipeline.svg")


if __name__ == "__main__":
    main()
