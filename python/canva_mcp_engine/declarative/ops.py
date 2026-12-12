"""Deterministic declarative operations for targeted PPTX slide creation and mutation."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

from ..core.io_utils import (
    atomic_save_pptx,
    deck_file_lock,
    ensure_slide,
    open_or_create_presentation,
)
from ..core.palette import parse_hex_tuple, resolve_palette_tokens
from ..core.slide_base import format_value
from ..core.typography import resolve_font_name


SHAPE_TYPE_MAP = {
    "rectangle": MSO_SHAPE.RECTANGLE,
    "rounded_rectangle": MSO_SHAPE.ROUNDED_RECTANGLE,
    "oval": MSO_SHAPE.OVAL,
    "circle": MSO_SHAPE.OVAL,
    "right_arrow": MSO_SHAPE.RIGHT_ARROW,
    "down_arrow": MSO_SHAPE.DOWN_ARROW,
    "chevron": MSO_SHAPE.CHEVRON,
}

ALIGN_MAP = {
    "left": PP_ALIGN.LEFT,
    "center": PP_ALIGN.CENTER,
    "right": PP_ALIGN.RIGHT,
    "justify": PP_ALIGN.JUSTIFY,
}

SUPPORTED_DECLARATIVE_ACTIONS = (
    "add_textbox",
    "add_shape",
    "add_card",
    "add_metric",
    "add_chart",
    "add_table",
    "add_image",
    "add_connector",
    "set_palette",
    "set_font",
    "move_element",
    "resize_element",
    "update_text",
    "delete_element",
)


def _find_target_shape(slide, params: dict[str, Any]):
    """Locate an existing shape by 0-based shapeIndex, elementId (shape_id), or shapeName."""
    shapes = list(slide.shapes)
    if params.get("shapeIndex") is not None:
        idx = int(params["shapeIndex"])
        if idx < 0 or idx >= len(shapes):
            raise IndexError(f"shapeIndex {idx} out of range (0..{len(shapes) - 1}).")
        return shapes[idx]
    if params.get("elementId") is not None:
        eid = int(params["elementId"])
        for sh in shapes:
            if sh.shape_id == eid:
                return sh
        raise LookupError(f"Shape with elementId {eid} not found.")
    if params.get("shapeName"):
        sname = str(params["shapeName"])
        for sh in shapes:
            if sh.name == sname:
                return sh
        raise LookupError(f"Shape with shapeName '{sname}' not found.")
    raise ValueError("Target selector required: provide 'shapeName', 'elementId', or 'shapeIndex'.")


def _apply_font_to_paragraph(p, font_name: str, font_size_pt: float, bold: bool, color: RGBColor, align: str | None = None) -> None:
    p.font.name = font_name
    p.font.size = Pt(font_size_pt)
    p.font.bold = bold
    p.font.color.rgb = color
    if align and align.lower() in ALIGN_MAP:
        p.alignment = ALIGN_MAP[align.lower()]


def _op_add_textbox(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    text = format_value(params.get("text"), "")
    if text == "" and params.get("allowEmpty") is not True:
        raise ValueError("add_textbox requires non-empty 'text'.")
    x = float(params.get("x", 1.0))
    y = float(params.get("y", 1.5))
    w = float(params.get("w", params.get("width", 6.0)))
    h = float(params.get("h", params.get("height", 1.2)))
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if params.get("name"):
        tb.name = str(params["name"])
    tf = tb.text_frame
    tf.word_wrap = bool(params.get("wordWrap", True))
    p = tf.paragraphs[0]
    p.text = text
    font_name = resolve_font_name(params.get("fontName") or state["font_name"])
    font_size = float(params.get("fontSize", 20))
    bold = bool(params.get("bold", False))
    fg_rgb = RGBColor(*parse_hex_tuple(params.get("color"), state["tokens"]["ink_tuple"]))
    _apply_font_to_paragraph(p, font_name, font_size, bold, fg_rgb, params.get("align"))
    return {"action": "add_textbox", "shapeId": tb.shape_id, "shapeName": tb.name, "text": text}


def _op_add_shape(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    kind = str(params.get("shapeType", "rounded_rectangle")).lower()
    mso_kind = SHAPE_TYPE_MAP.get(kind, MSO_SHAPE.ROUNDED_RECTANGLE)
    x = float(params.get("x", 1.0))
    y = float(params.get("y", 2.0))
    w = float(params.get("w", params.get("width", 4.0)))
    h = float(params.get("h", params.get("height", 2.0)))
    sh = slide.shapes.add_shape(mso_kind, Inches(x), Inches(y), Inches(w), Inches(h))
    if params.get("name"):
        sh.name = str(params["name"])
    if params.get("fillColor"):
        sh.fill.solid()
        sh.fill.fore_color.rgb = RGBColor(*parse_hex_tuple(params["fillColor"]))
    elif params.get("noFill"):
        sh.fill.background()
    else:
        sh.fill.solid()
        sh.fill.fore_color.rgb = state["tokens"]["bg"]
    if params.get("borderColor"):
        sh.line.color.rgb = RGBColor(*parse_hex_tuple(params["borderColor"]))
        sh.line.width = Pt(float(params.get("borderWidth", 1.5)))
    elif params.get("noBorder"):
        sh.line.fill.background()
    else:
        sh.line.color.rgb = state["tokens"]["accent"]
        sh.line.width = Pt(float(params.get("borderWidth", 1.5)))

    if params.get("text") is not None:
        tf = sh.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = format_value(params.get("text"), "")
        font_name = resolve_font_name(params.get("fontName") or state["font_name"])
        fg_rgb = RGBColor(*parse_hex_tuple(params.get("color"), state["tokens"]["ink_tuple"]))
        _apply_font_to_paragraph(
            p, font_name, float(params.get("fontSize", 18)), bool(params.get("bold", False)), fg_rgb, params.get("align")
        )
    return {"action": "add_shape", "shapeId": sh.shape_id, "shapeName": sh.name}


def _op_add_card(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    x = float(params.get("x", 1.0))
    y = float(params.get("y", 2.0))
    w = float(params.get("w", params.get("width", 5.5)))
    h = float(params.get("h", params.get("height", 3.2)))
    tokens = state["tokens"]
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    card.name = str(params.get("name") or f"Card_{card.shape_id}")
    card.fill.solid()
    card.fill.fore_color.rgb = RGBColor(*parse_hex_tuple(params.get("fillColor"), tokens["surface_tuple"]))
    card.line.color.rgb = RGBColor(*parse_hex_tuple(params.get("borderColor"), tokens["accent_tuple"]))
    card.line.width = Pt(float(params.get("borderWidth", 2.0)))

    tf = card.text_frame
    tf.word_wrap = True
    font_name = resolve_font_name(params.get("fontName") or state["font_name"])
    title = format_value(params.get("title"), "")
    body = format_value(params.get("body", params.get("text")), "")

    if title:
        p0 = tf.paragraphs[0]
        p0.text = title
        _apply_font_to_paragraph(p0, font_name, float(params.get("titleSize", 22)), True, tokens["accent_on_surface"])
        p0.space_after = Pt(6)
    if body:
        p1 = tf.add_paragraph() if title else tf.paragraphs[0]
        p1.text = body
        _apply_font_to_paragraph(p1, font_name, float(params.get("fontSize", 18)), False, tokens["ink"])

    return {"action": "add_card", "shapeId": card.shape_id, "shapeName": card.name}


def _op_add_metric(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    x = float(params.get("x", 1.0))
    y = float(params.get("y", 2.0))
    w = float(params.get("w", params.get("width", 4.2)))
    h = float(params.get("h", params.get("height", 2.6)))
    tokens = state["tokens"]
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    card.name = str(params.get("name") or f"Metric_{card.shape_id}")
    card.fill.solid()
    card.fill.fore_color.rgb = tokens["bg"]
    card.line.color.rgb = tokens["accent"]
    card.line.width = Pt(2.0)

    tf = card.text_frame
    tf.word_wrap = True
    font_name = resolve_font_name(params.get("fontName") or state["font_name"])
    label = format_value(params.get("label"), "METRIC")
    value = format_value(params.get("value"), "N/A")
    subtext = format_value(params.get("subtext"), "")

    p0 = tf.paragraphs[0]
    p0.text = label
    _apply_font_to_paragraph(p0, font_name, float(params.get("labelSize", 18)), True, tokens["muted"], "center")

    p1 = tf.add_paragraph()
    p1.text = value
    _apply_font_to_paragraph(p1, font_name, float(params.get("valueSize", 44)), True, tokens["accent_on_surface"], "center")

    if subtext:
        p2 = tf.add_paragraph()
        p2.text = subtext
        _apply_font_to_paragraph(p2, font_name, float(params.get("subtextSize", 16)), False, tokens["ink"], "center")

    return {"action": "add_metric", "shapeId": card.shape_id, "shapeName": card.name, "value": value}


def _op_add_chart(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    categories = params.get("categories") or []
    series = params.get("series") or []
    if not categories or not series:
        raise ValueError("add_chart requires non-empty 'categories' and 'series'.")
    chart_data = CategoryChartData()
    chart_data.categories = [format_value(c) for c in categories]
    for s in series:
        vals = s.get("values") or []
        if len(vals) != len(categories):
            raise ValueError(f"Series '{s.get('name')}' length must equal categories length.")
        chart_data.add_series(format_value(s.get("name"), "Series"), vals)
    ct = str(params.get("chartType", "column")).lower()
    enum_map = {
        "line": XL_CHART_TYPE.LINE_MARKERS,
        "column": XL_CHART_TYPE.COLUMN_CLUSTERED,
        "bar": XL_CHART_TYPE.BAR_CLUSTERED,
        "pie": XL_CHART_TYPE.PIE,
    }
    chart_shape = slide.shapes.add_chart(
        enum_map.get(ct, XL_CHART_TYPE.COLUMN_CLUSTERED),
        Inches(float(params.get("x", 1.0))),
        Inches(float(params.get("y", 2.0))),
        Inches(float(params.get("w", params.get("width", 9.0)))),
        Inches(float(params.get("h", params.get("height", 5.0)))),
        chart_data,
    )
    if params.get("name"):
        chart_shape.name = str(params["name"])
    return {"action": "add_chart", "shapeId": chart_shape.shape_id, "shapeName": chart_shape.name}


def _op_add_table(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    headers = params.get("headers") or []
    rows = params.get("rows") or []
    if not headers and not rows:
        raise ValueError("add_table requires 'headers' or 'rows'.")
    total_rows = (1 if headers else 0) + len(rows)
    total_cols = len(headers) if headers else len(rows[0])
    tbl_shape = slide.shapes.add_table(
        total_rows,
        total_cols,
        Inches(float(params.get("x", 1.0))),
        Inches(float(params.get("y", 2.0))),
        Inches(float(params.get("w", params.get("width", 12.0)))),
        Inches(float(params.get("h", params.get("height", 4.0)))),
    )
    if params.get("name"):
        tbl_shape.name = str(params["name"])
    table = tbl_shape.table
    font_name = resolve_font_name(params.get("fontName") or state["font_name"])
    tokens = state["tokens"]
    r_offset = 0
    if headers:
        for c_idx, h_val in enumerate(headers):
            cell = table.cell(0, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = tokens["accent"]
            p = cell.text_frame.paragraphs[0]
            p.text = format_value(h_val, "")
            _apply_font_to_paragraph(p, font_name, float(params.get("headerSize", 16)), True, tokens["accent_ink"])
        r_offset = 1
    for r_idx, row_vals in enumerate(rows):
        for c_idx in range(min(total_cols, len(row_vals))):
            cell = table.cell(r_idx + r_offset, c_idx)
            p = cell.text_frame.paragraphs[0]
            p.text = format_value(row_vals[c_idx], "N/A")
            _apply_font_to_paragraph(p, font_name, float(params.get("fontSize", 14)), False, tokens["ink"])
    return {"action": "add_table", "shapeId": tbl_shape.shape_id, "shapeName": tbl_shape.name, "rows": total_rows, "cols": total_cols}


def _op_add_image(slide, params: dict[str, Any], _state: dict[str, Any]) -> dict[str, Any]:
    img_path = params.get("imagePath") or params.get("path")
    if not img_path:
        raise ValueError("add_image requires 'imagePath'.")
    p_obj = Path(str(img_path))
    if not p_obj.is_file():
        raise FileNotFoundError(f"Image file not found: '{img_path}'")
    w = params.get("w", params.get("width"))
    h = params.get("h", params.get("height"))
    pic = slide.shapes.add_picture(
        str(p_obj),
        Inches(float(params.get("x", 1.0))),
        Inches(float(params.get("y", 2.0))),
        width=Inches(float(w)) if w is not None else None,
        height=Inches(float(h)) if h is not None else None,
    )
    if params.get("name"):
        pic.name = str(params["name"])
    return {"action": "add_image", "shapeId": pic.shape_id, "shapeName": pic.name}


def _op_add_connector(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    x1 = float(params.get("x1", params.get("x", 1.0)))
    y1 = float(params.get("y1", params.get("y", 3.0)))
    x2 = float(params.get("x2", x1 + float(params.get("dx", 2.0))))
    y2 = float(params.get("y2", y1 + float(params.get("dy", 0.0))))
    conn = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    if params.get("name"):
        conn.name = str(params["name"])
    conn.line.color.rgb = RGBColor(*parse_hex_tuple(params.get("color"), state["tokens"]["accent_tuple"]))
    conn.line.width = Pt(float(params.get("widthPt", 2.0)))
    return {"action": "add_connector", "shapeId": conn.shape_id, "shapeName": conn.name}


def _op_set_palette(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    palette = params.get("palette") or {
        k: params[k]
        for k in ("bg", "surface", "ink", "muted", "accent", "accentInk", "secondary", "gold")
        if k in params
    }
    state["tokens"] = resolve_palette_tokens(palette)
    if params.get("applyToBackground", True):
        for sh in slide.shapes:
            if sh.name == "Native Canvas Background":
                sh.fill.solid()
                sh.fill.fore_color.rgb = state["tokens"]["surface"]
    return {"action": "set_palette", "applied": True}


def _op_set_font(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    font_name = resolve_font_name(params.get("fontName") or params.get("fontFamily"))
    state["font_name"] = font_name
    font_size = params.get("fontSize")
    updated = 0
    if params.get("applyToSlide", False):
        for sh in slide.shapes:
            if sh.has_text_frame:
                for p in sh.text_frame.paragraphs:
                    for r in p.runs:
                        r.font.name = font_name
                        if font_size is not None:
                            r.font.size = Pt(float(font_size))
                        updated += 1
    return {"action": "set_font", "fontName": font_name, "runsUpdated": updated}


def _op_move_element(slide, params: dict[str, Any], _state: dict[str, Any]) -> dict[str, Any]:
    sh = _find_target_shape(slide, params)
    if params.get("x") is not None:
        sh.left = Inches(float(params["x"]))
    if params.get("y") is not None:
        sh.top = Inches(float(params["y"]))
    if params.get("dx") is not None:
        sh.left = int(sh.left + Inches(float(params["dx"])))
    if params.get("dy") is not None:
        sh.top = int(sh.top + Inches(float(params["dy"])))
    return {
        "action": "move_element",
        "shapeId": sh.shape_id,
        "shapeName": sh.name,
        "leftInches": round(sh.left.inches, 3),
        "topInches": round(sh.top.inches, 3),
    }


def _op_resize_element(slide, params: dict[str, Any], _state: dict[str, Any]) -> dict[str, Any]:
    sh = _find_target_shape(slide, params)
    w = params.get("w", params.get("width"))
    h = params.get("h", params.get("height"))
    if w is not None:
        val_w = float(w)
        if val_w <= 0:
            raise ValueError("width must be > 0.")
        sh.width = Inches(val_w)
    if h is not None:
        val_h = float(h)
        if val_h <= 0:
            raise ValueError("height must be > 0.")
        sh.height = Inches(val_h)
    return {
        "action": "resize_element",
        "shapeId": sh.shape_id,
        "shapeName": sh.name,
        "widthInches": round(sh.width.inches, 3),
        "heightInches": round(sh.height.inches, 3),
    }


def _op_update_text(slide, params: dict[str, Any], state: dict[str, Any]) -> dict[str, Any]:
    sh = _find_target_shape(slide, params)
    if not sh.has_text_frame:
        raise ValueError(f"Target shape '{sh.name}' does not have a text frame.")
    new_text = format_value(params.get("text"), "")
    tf = sh.text_frame
    first_para = tf.paragraphs[0]
    # Preserve existing formatting on first run if present, updating only requested attributes.
    existing_font = first_para.font.name or state["font_name"]
    existing_size = first_para.font.size
    existing_bold = first_para.font.bold
    existing_color = None
    if first_para.runs:
        r0 = first_para.runs[0]
        existing_font = r0.font.name or existing_font
        existing_size = r0.font.size or existing_size
        existing_bold = r0.font.bold if r0.font.bold is not None else existing_bold
        try:
            if r0.font.color and r0.font.color.rgb:
                existing_color = r0.font.color.rgb
        except Exception:
            existing_color = None

    tf.clear()
    p = tf.paragraphs[0]
    p.text = new_text
    p.font.name = resolve_font_name(params.get("fontName") or existing_font)
    if params.get("fontSize") is not None:
        p.font.size = Pt(float(params["fontSize"]))
    elif existing_size is not None:
        p.font.size = existing_size
    if params.get("bold") is not None:
        p.font.bold = bool(params["bold"])
    elif existing_bold is not None:
        p.font.bold = existing_bold
    if params.get("color"):
        p.font.color.rgb = RGBColor(*parse_hex_tuple(params["color"]))
    elif existing_color is not None:
        p.font.color.rgb = existing_color
    return {"action": "update_text", "shapeId": sh.shape_id, "shapeName": sh.name, "text": new_text}


def _op_delete_element(slide, params: dict[str, Any], _state: dict[str, Any]) -> dict[str, Any]:
    sh = _find_target_shape(slide, params)
    sid, sname = sh.shape_id, sh.name
    slide.shapes._spTree.remove(sh._element)
    return {"action": "delete_element", "shapeId": sid, "shapeName": sname, "deleted": True}


OP_HANDLERS = {
    "add_textbox": _op_add_textbox,
    "add_shape": _op_add_shape,
    "add_card": _op_add_card,
    "add_metric": _op_add_metric,
    "add_chart": _op_add_chart,
    "add_table": _op_add_table,
    "add_image": _op_add_image,
    "add_connector": _op_add_connector,
    "set_palette": _op_set_palette,
    "set_font": _op_set_font,
    "move_element": _op_move_element,
    "resize_element": _op_resize_element,
    "update_text": _op_update_text,
    "delete_element": _op_delete_element,
}


def execute_declarative_operations(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate and apply declarative operations on a target slide without wiping existing shapes."""
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    ops = payload.get("operations") or []
    if not isinstance(ops, list) or len(ops) == 0:
        raise ValueError("operations must be a non-empty array of declarative layout operations.")

    for idx, op in enumerate(ops):
        action = op.get("action") if isinstance(op, dict) else None
        if action not in OP_HANDLERS:
            raise ValueError(f"Operation #{idx + 1} has unsupported action '{action}'.")

    slide_number = int(payload.get("slideNumber", 1))
    width_in = float(payload.get("widthInches", 20.0))
    height_in = float(payload.get("heightInches", 11.25))
    backup = bool(payload.get("backup", True))

    state = {
        "tokens": resolve_palette_tokens(payload.get("palette")),
        "font_name": resolve_font_name(payload.get("fontName")),
    }

    applied: list[dict[str, Any]] = []
    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, width_inches=width_in, height_inches=height_in)
        slide = ensure_slide(prs, slide_number)
        shapes_before = len(slide.shapes)
        for op in ops:
            action = op["action"]
            params = op.get("params") or {}
            res = OP_HANDLERS[action](slide, params, state)
            applied.append(res)
        shapes_after = len(slide.shapes)
        save_info = atomic_save_pptx(prs, ppt_path, backup=backup)

    return {
        "ok": True,
        "slideNumber": slide_number,
        "shapesBefore": shapes_before,
        "shapesAfter": shapes_after,
        "operationsAppliedCount": len(applied),
        "appliedOperations": applied,
        **save_info,
    }
