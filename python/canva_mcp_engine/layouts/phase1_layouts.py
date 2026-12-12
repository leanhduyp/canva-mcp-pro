"""Core 10 Phase-1 slide layout builders using modular, zero-interpolation python-pptx logic."""

from __future__ import annotations

import os
import re
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

from ..core.palette import ensure_accessible_fg, resolve_palette_tokens
from ..core.slide_base import (
    add_bottom_banner,
    format_value,
    is_present,
    scale_pt,
    setup_slide_canvas,
)


def _parse_numeric_count(val: Any) -> int | None:
    """Parse a non-negative integer count without treating percentages or text as counts."""
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, int):
        return val if val >= 0 else None
    if isinstance(val, float):
        return int(val) if val >= 0 and val.is_integer() else None
    if isinstance(val, str):
        s = val.strip()
        if not s or "%" in s:
            return None
        if re.fullmatch(r"\d+", s):
            return int(s)
        if re.fullmatch(r"\d{1,3}(,\d{3})+", s):
            return int(s.replace(",", ""))
    return None


def _status_style(status: str | None, tokens: dict[str, Any]) -> tuple[RGBColor, RGBColor, RGBColor]:
    """Map status tag to (fill_rgb, border_rgb, accent_ink_rgb) using palette tokens."""
    if status == "success":
        return tokens["success_bg"], tokens["success_border"], tokens["success_ink"]
    if status == "danger":
        return tokens["danger_bg"], tokens["danger_border"], tokens["danger_ink"]
    if status == "warning":
        return tokens["warning_bg"], tokens["warning_border"], tokens["warning_ink"]
    return tokens["bg"], tokens["muted"], tokens["accent_on_surface"]


def build_kpi_dashboard(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build KPI Dashboard layout with metric cards and optional diagnostic boxes."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]
    top_kpi = ctx["content_top_in"] + 0.15 * sy

    metrics = data.get("kpiMetrics") or []
    if not metrics:
        raise ValueError("kpiMetrics must contain at least 1 metric.")

    diags = data.get("diagnosticBoxes") or []
    has_bottom = is_present(data.get("bottomTakeaway"))
    has_diags = len(diags) > 0

    gap = 0.33 * sx
    n = len(metrics)
    card_w = (usable_w - (n - 1) * gap) / n
    avail_h = ctx["h_in"] - top_kpi - (1.95 * sy if has_bottom else 0.65 * sy)
    card_h = min(3.30 * sy, avail_h * (0.50 if has_diags else 0.85))

    for i, m in enumerate(metrics):
        col_left = margin_x + i * (card_w + gap)
        c_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(col_left),
            Inches(top_kpi),
            Inches(card_w),
            Inches(card_h),
        )
        c_box.name = f"KPI Card {i + 1}"
        fill_col, border_col, val_col = _status_style(m.get("status"), tokens)
        c_box.fill.solid()
        c_box.fill.fore_color.rgb = fill_col
        c_box.line.color.rgb = border_col
        c_box.line.width = Pt(2.0)

        tf_c = c_box.text_frame
        tf_c.word_wrap = True

        p0 = tf_c.paragraphs[0]
        p0.text = format_value(m.get("label"), "")
        p0.alignment = PP_ALIGN.CENTER
        p0.font.name = fonts["title"]
        p0.font.size = Pt(scale_pt(22, sx, sy, 12))
        p0.font.bold = True
        p0.font.color.rgb = tokens["muted"]
        p0.space_after = Pt(4)

        p1 = tf_c.add_paragraph()
        p1.text = format_value(m.get("value"), "N/A")
        p1.alignment = PP_ALIGN.CENTER
        p1.font.name = fonts["title"]
        p1.font.size = Pt(scale_pt(52 if n <= 4 else 42, sx, sy, 22))
        p1.font.bold = True
        p1.font.color.rgb = val_col
        p1.space_after = Pt(4)

        sub = format_value(m.get("subtext"), "")
        if sub:
            p2 = tf_c.add_paragraph()
            p2.text = sub
            p2.alignment = PP_ALIGN.CENTER
            p2.font.name = fonts["body"]
            p2.font.size = Pt(scale_pt(22, sx, sy, 11))
            p2.font.color.rgb = tokens["ink"]

    if has_diags:
        diag_top = top_kpi + card_h + 0.30 * sy
        diag_h = max(1.80 * sy, ctx["h_in"] - diag_top - (1.85 * sy if has_bottom else 0.55 * sy))
        diag_gap = 0.30 * sx
        nd = min(len(diags), 2)
        diag_w = (usable_w - (nd - 1) * diag_gap) / nd
        for i, d in enumerate(diags[:2]):
            d_left = margin_x + i * (diag_w + diag_gap)
            d_box = slide.shapes.add_shape(
                MSO_SHAPE.ROUNDED_RECTANGLE,
                Inches(d_left),
                Inches(diag_top),
                Inches(diag_w),
                Inches(diag_h),
            )
            d_box.name = f"Diagnostic Box {i + 1}"
            d_type = d.get("type")
            if d_type == "warning":
                d_fill, d_border, d_title_col = tokens["warning_bg"], tokens["warning_border"], tokens["warning_ink"]
            elif d_type == "solution":
                d_fill, d_border, d_title_col = tokens["success_bg"], tokens["success_border"], tokens["success_ink"]
            else:
                d_fill, d_border, d_title_col = tokens["bg"], tokens["accent"], tokens["accent_on_surface"]

            d_box.fill.solid()
            d_box.fill.fore_color.rgb = d_fill
            d_box.line.color.rgb = d_border
            d_box.line.width = Pt(2.0)

            tf_d = d_box.text_frame
            tf_d.word_wrap = True
            p_dt = tf_d.paragraphs[0]
            p_dt.text = format_value(d.get("title"), "")
            p_dt.font.name = fonts["title"]
            p_dt.font.size = Pt(scale_pt(24, sx, sy, 13))
            p_dt.font.bold = True
            p_dt.font.color.rgb = d_title_col
            p_dt.space_after = Pt(6)

            p_db = tf_d.add_paragraph()
            p_db.text = format_value(d.get("body"), "")
            p_db.font.name = fonts["body"]
            p_db.font.size = Pt(scale_pt(21, sx, sy, 11))
            p_db.font.color.rgb = tokens["ink"]

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "kpi_dashboard", "metricsRendered": n}


def build_card_comparison(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build multi-column Card Comparison Matrix layout."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]
    top_p = ctx["content_top_in"] + 0.05 * sy

    cols = data.get("columns") or []
    if not cols:
        raise ValueError("columns must contain at least 1 comparison card.")

    has_bottom = is_present(data.get("bottomTakeaway"))
    col_h = ctx["h_in"] - top_p - (1.85 * sy if has_bottom else 0.55 * sy)
    gap = 0.30 * sx
    n = len(cols)
    col_w = (usable_w - (n - 1) * gap) / n

    for i, c in enumerate(cols):
        col_left = margin_x + i * (col_w + gap)
        is_hero = bool(c.get("isHero", False))

        c_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(col_left),
            Inches(top_p),
            Inches(col_w),
            Inches(col_h),
        )
        c_box.name = f"Comparison Card {i + 1}"
        c_box.fill.solid()
        if is_hero:
            c_box.fill.fore_color.rgb = tokens["success_bg"]
            c_box.line.color.rgb = tokens["success_border"]
            c_box.line.width = Pt(3.0)
            header_bg = tokens["success_border"]
            val_col = tokens["success_ink"]
        else:
            c_box.fill.fore_color.rgb = tokens["bg"]
            c_box.line.color.rgb = tokens["muted"]
            c_box.line.width = Pt(1.5)
            header_bg = tokens["accent"]
            val_col = tokens["accent_on_surface"]

        hdr_h = 0.75 * sy
        h_box = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            Inches(col_left),
            Inches(top_p),
            Inches(col_w),
            Inches(hdr_h),
        )
        h_box.name = f"Comparison Header {i + 1}"
        h_box.fill.solid()
        h_box.fill.fore_color.rgb = header_bg
        h_box.line.fill.background()
        tf_h = h_box.text_frame
        tf_h.word_wrap = True
        p_h = tf_h.paragraphs[0]
        p_h.text = format_value(c.get("badge"), f"Option {i + 1}")
        p_h.alignment = PP_ALIGN.CENTER
        p_h.font.name = fonts["title"]
        p_h.font.size = Pt(scale_pt(22, sx, sy, 12))
        p_h.font.bold = True
        p_h.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF) if is_hero else tokens["accent_ink"]

        tb = slide.shapes.add_textbox(
            Inches(col_left + 0.20 * sx),
            Inches(top_p + hdr_h + 0.12 * sy),
            Inches(col_w - 0.40 * sx),
            Inches(col_h - hdr_h - 0.20 * sy),
        )
        tb.name = f"Comparison Body {i + 1}"
        tf = tb.text_frame
        tf.word_wrap = True

        first_para = True

        def add_line(text: str, pt_size: float, bold: bool = False, color: RGBColor = tokens["ink"], space_after: int = 4):
            nonlocal first_para
            p = tf.paragraphs[0] if first_para else tf.add_paragraph()
            first_para = False
            p.text = text
            p.font.name = fonts["title"] if bold else fonts["body"]
            p.font.size = Pt(scale_pt(pt_size, sx, sy, 11))
            p.font.bold = bold
            p.font.color.rgb = color
            p.space_after = Pt(space_after)

        if is_present(c.get("paramVal")):
            param_lbl = format_value(c.get("paramLabel"), "")
            prefix = f"{param_lbl} " if param_lbl else ""
            add_line(f"{prefix}{format_value(c.get('paramVal'))}", 21, bold=True, color=tokens["ink"])

        if is_present(c.get("valScore")):
            score_lbl = format_value(c.get("scoreLabel"), "")
            if score_lbl:
                add_line(score_lbl, 19, bold=False, color=tokens["muted"], space_after=2)
            add_line(format_value(c.get("valScore")), 28, bold=True, color=val_col)

        if is_present(c.get("struct")):
            add_line(format_value(c.get("struct")), 20, bold=True, color=tokens["ink"])

        if is_present(c.get("impact")):
            add_line(format_value(c.get("impact")), 20, bold=True, color=val_col, space_after=6)

        if is_present(c.get("desc")):
            add_line(format_value(c.get("desc")), 20, bold=False, color=tokens["ink"])

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "card_comparison", "columnsRendered": n}


def build_split_architecture(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build 2-panel Split Architecture slide with optional bottom banner."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    lp = data.get("leftPanel") or {}
    rp = data.get("rightPanel") or {}
    has_bottom = bool(data.get("bottomBanner") and is_present(data["bottomBanner"].get("content")))

    top_c = ctx["content_top_in"] + 0.05 * sy
    h_c = ctx["h_in"] - top_c - (1.90 * sy if has_bottom else 0.55 * sy)
    gap = 0.45 * sx
    w_panel = (usable_w - gap) / 2.0
    panels = [
        ("Left", margin_x, lp, False),
        ("Right", margin_x + w_panel + gap, rp, True),
    ]

    for side_name, x_in, panel, is_secondary in panels:
        card = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(x_in),
            Inches(top_c),
            Inches(w_panel),
            Inches(h_c),
        )
        card.name = f"{side_name} Panel Card"
        card.fill.solid()
        card.fill.fore_color.rgb = tokens["bg"]
        border_col = tokens["secondary"] if is_secondary else tokens["accent"]
        card.line.color.rgb = border_col
        card.line.width = Pt(2.5)

        hdr_h = 0.80 * sy
        hdr = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            Inches(x_in),
            Inches(top_c),
            Inches(w_panel),
            Inches(hdr_h),
        )
        hdr.name = f"{side_name} Panel Header"
        hdr.fill.solid()
        hdr.fill.fore_color.rgb = border_col
        hdr.line.fill.background()
        tf_h = hdr.text_frame
        tf_h.word_wrap = True
        p_h = tf_h.paragraphs[0]
        p_h.text = format_value(panel.get("header"), f"{side_name} Panel")
        p_h.alignment = PP_ALIGN.CENTER
        p_h.font.name = fonts["title"]
        p_h.font.size = Pt(scale_pt(23, sx, sy, 13))
        p_h.font.bold = True
        p_h.font.color.rgb = tokens["accent_ink"] if not is_secondary else ensure_accessible_fg(
            tokens["raw"]["secondary"] and (0, 176, 240) or (2, 132, 199), (255, 255, 255), 4.5
        )
        # Ensure high contrast text on header regardless of secondary shade
        p_h.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF) if not is_secondary else RGBColor(0x0F, 0x17, 0x2A) if not tokens["is_dark"] else RGBColor(0xFF, 0xFF, 0xFF)
        if not is_secondary:
            p_h.font.color.rgb = tokens["accent_ink"]
        else:
            from ..core.palette import parse_hex_tuple
            sec_rgb = parse_hex_tuple(tokens["raw"].get("secondary"), (2, 132, 199))
            p_h.font.color.rgb = ensure_accessible_fg(sec_rgb, (255, 255, 255), 4.5)

        tb = slide.shapes.add_textbox(
            Inches(x_in + 0.25 * sx),
            Inches(top_c + hdr_h + 0.15 * sy),
            Inches(w_panel - 0.50 * sx),
            Inches(h_c - hdr_h - 0.25 * sy),
        )
        tb.name = f"{side_name} Panel Body"
        tf = tb.text_frame
        tf.word_wrap = True

        points = panel.get("points") or []
        for idx_pt, pt_item in enumerate(points):
            p_t = tf.paragraphs[0] if idx_pt == 0 else tf.add_paragraph()
            r_t = p_t.add_run()
            r_t.text = "• " + format_value(pt_item.get("title"), "") + " "
            r_t.font.name = fonts["title"]
            r_t.font.size = Pt(scale_pt(22, sx, sy, 12))
            r_t.font.bold = True
            r_t.font.color.rgb = tokens["accent_on_surface"]

            r_d = p_t.add_run()
            r_d.text = format_value(pt_item.get("desc"), "")
            r_d.font.name = fonts["body"]
            r_d.font.size = Pt(scale_pt(21, sx, sy, 11))
            r_d.font.color.rgb = tokens["ink"]
            p_t.space_after = Pt(10)

    if has_bottom:
        bb = data["bottomBanner"]
        add_bottom_banner(
            slide,
            ctx,
            tokens,
            bb.get("content", ""),
            prefix=format_value(bb.get("prefix"), ""),
        )

    return {"layout": "split_architecture"}


def build_pipeline_slide(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build horizontal multi-step Pipeline Flow slide."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    steps = data.get("steps") or []
    if not steps:
        raise ValueError("steps must contain at least 1 pipeline step.")

    has_bottom = is_present(data.get("bottomTakeaway"))
    top_pos = ctx["content_top_in"] + 0.05 * sy
    card_h = ctx["h_in"] - top_pos - (1.85 * sy if has_bottom else 0.55 * sy)
    gap = 0.40 * sx
    n = len(steps)
    card_w = (usable_w - (n - 1) * gap) / n

    for i, s in enumerate(steps):
        col_left = margin_x + i * (card_w + gap)
        is_hero = bool(s.get("isHero", False))

        c_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(col_left),
            Inches(top_pos),
            Inches(card_w),
            Inches(card_h),
        )
        c_box.name = f"Pipeline Card {i + 1}"
        c_box.fill.solid()
        if is_hero:
            c_box.fill.fore_color.rgb = tokens["success_bg"]
            c_box.line.color.rgb = tokens["success_border"]
            c_box.line.width = Pt(3.0)
            badge_bg = tokens["success_border"]
            title_col = tokens["success_ink"]
        else:
            c_box.fill.fore_color.rgb = tokens["bg"]
            c_box.line.color.rgb = tokens["muted"]
            c_box.line.width = Pt(1.5)
            badge_bg = tokens["accent"]
            title_col = tokens["accent_on_surface"]

        b_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(col_left + 0.20 * sx),
            Inches(top_pos + 0.20 * sy),
            Inches(1.00 * sx),
            Inches(0.55 * sy),
        )
        b_box.name = f"Pipeline Badge {i + 1}"
        b_box.fill.solid()
        b_box.fill.fore_color.rgb = badge_bg
        b_box.line.fill.background()
        tf_b = b_box.text_frame
        p_b = tf_b.paragraphs[0]
        p_b.text = format_value(s.get("stepNumber"), f"0{i + 1}")
        p_b.alignment = PP_ALIGN.CENTER
        p_b.font.name = fonts["title"]
        p_b.font.size = Pt(scale_pt(22, sx, sy, 12))
        p_b.font.bold = True
        p_b.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF) if is_hero else tokens["accent_ink"]

        if is_present(s.get("tag")):
            tag_box = slide.shapes.add_textbox(
                Inches(col_left + 1.30 * sx),
                Inches(top_pos + 0.20 * sy),
                Inches(card_w - 1.45 * sx),
                Inches(0.55 * sy),
            )
            tag_box.name = f"Pipeline Tag {i + 1}"
            tf_t = tag_box.text_frame
            tf_t.word_wrap = True
            p_t = tf_t.paragraphs[0]
            p_t.text = format_value(s.get("tag")).upper()
            p_t.font.name = fonts["title"]
            p_t.font.size = Pt(scale_pt(19, sx, sy, 11))
            p_t.font.bold = True
            p_t.font.color.rgb = tokens["muted"]

        tb = slide.shapes.add_textbox(
            Inches(col_left + 0.20 * sx),
            Inches(top_pos + 0.90 * sy),
            Inches(card_w - 0.40 * sx),
            Inches(card_h - 1.05 * sy),
        )
        tb.name = f"Pipeline Body {i + 1}"
        tf = tb.text_frame
        tf.word_wrap = True

        p_title = tf.paragraphs[0]
        p_title.text = format_value(s.get("title"), f"Step {i + 1}")
        p_title.font.name = fonts["title"]
        p_title.font.size = Pt(scale_pt(23, sx, sy, 12))
        p_title.font.bold = True
        p_title.font.color.rgb = title_col
        p_title.space_after = Pt(8)

        p_desc = tf.add_paragraph()
        p_desc.text = format_value(s.get("desc"), "")
        p_desc.font.name = fonts["body"]
        p_desc.font.size = Pt(scale_pt(21, sx, sy, 11))
        p_desc.font.color.rgb = tokens["ink"]

        if i < n - 1:
            arrow_left = col_left + card_w + 0.06 * sx
            arrow = slide.shapes.add_shape(
                MSO_SHAPE.RIGHT_ARROW,
                Inches(arrow_left),
                Inches(top_pos + card_h * 0.45),
                Inches(0.28 * sx),
                Inches(0.45 * sy),
            )
            arrow.name = f"Pipeline Connector {i + 1}"
            arrow.fill.solid()
            arrow.fill.fore_color.rgb = tokens["accent"]
            arrow.line.fill.background()

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "pipeline_flow", "stepsRendered": n}


def build_confusion_matrix(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build Confusion Matrix slide; calculates sample total dynamically without fabricating metrics."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    m = data.get("matrix") or {}
    for key in ("tp", "fp", "fn", "tn"):
        if key not in m or m[key] is None:
            raise ValueError(f"Confusion matrix requires explicit '{key}' entry.")

    tp_info = m["tp"]
    fp_info = m["fp"]
    fn_info = m["fn"]
    tn_info = m["tn"]

    tp_n = _parse_numeric_count(tp_info.get("value"))
    fp_n = _parse_numeric_count(fp_info.get("value"))
    fn_n = _parse_numeric_count(fn_info.get("value"))
    tn_n = _parse_numeric_count(tn_info.get("value"))

    computed_total: int | None = None
    if all(v is not None for v in (tp_n, fp_n, fn_n, tn_n)):
        computed_total = tp_n + fp_n + fn_n + tn_n  # type: ignore[operator]

    custom_matrix_title = format_value(data.get("matrixTitle"), "")
    if custom_matrix_title:
        banner_text = custom_matrix_title
    elif computed_total is not None:
        banner_text = f"MA TRẬN NHẦM LẪN ({computed_total:,} MẪU)"
    else:
        banner_text = "MA TRẬN NHẦM LẪN"

    metrics = data.get("metrics") or []
    ci = data.get("clinicalInsight") or data.get("insightBox")
    has_right_panel = len(metrics) > 0 or bool(ci and is_present(ci.get("body")))
    has_bottom = is_present(data.get("bottomTakeaway"))

    grid_x = margin_x
    grid_y = ctx["content_top_in"] + 0.05 * sy
    avail_h = ctx["h_in"] - grid_y - (1.88 * sy if has_bottom else 0.55 * sy)
    grid_w = 9.20 * sx if has_right_panel else usable_w
    gap = 0.20 * sx
    hdr_h = 0.55 * sy
    q_w = (grid_w - gap) / 2.0
    q_h = (avail_h - hdr_h - 0.30 * sy) / 2.0

    hdr = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(grid_x),
        Inches(grid_y),
        Inches(grid_w),
        Inches(hdr_h),
    )
    hdr.name = "Confusion Matrix Header"
    hdr.fill.solid()
    hdr.fill.fore_color.rgb = tokens["accent"]
    hdr.line.fill.background()
    tf_h = hdr.text_frame
    p_h = tf_h.paragraphs[0]
    p_h.text = banner_text
    p_h.alignment = PP_ALIGN.CENTER
    p_h.font.name = fonts["title"]
    p_h.font.size = Pt(scale_pt(22, sx, sy, 12))
    p_h.font.bold = True
    p_h.font.color.rgb = tokens["accent_ink"]

    top_q = grid_y + hdr_h + 0.12 * sy

    def draw_quadrant(name: str, x: float, y: float, label: str, val: Any, desc: Any, status: str) -> None:
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(q_w), Inches(q_h)
        )
        box.name = name
        fill_c, border_c, val_c = _status_style(status, tokens)
        box.fill.solid()
        box.fill.fore_color.rgb = fill_c
        box.line.color.rgb = border_c
        box.line.width = Pt(2.0)

        tf = box.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = format_value(label, name)
        p0.alignment = PP_ALIGN.CENTER
        p0.font.name = fonts["title"]
        p0.font.size = Pt(scale_pt(21, sx, sy, 11))
        p0.font.bold = True
        p0.font.color.rgb = val_c

        p1 = tf.add_paragraph()
        p1.text = format_value(val, "N/A")
        p1.alignment = PP_ALIGN.CENTER
        p1.font.name = fonts["title"]
        p1.font.size = Pt(scale_pt(38, sx, sy, 18))
        p1.font.bold = True
        p1.font.color.rgb = val_c

        desc_txt = format_value(desc, "")
        if desc_txt:
            p2 = tf.add_paragraph()
            p2.text = desc_txt
            p2.alignment = PP_ALIGN.CENTER
            p2.font.name = fonts["body"]
            p2.font.size = Pt(scale_pt(19, sx, sy, 10))
            p2.font.color.rgb = tokens["ink"]

    draw_quadrant(
        "TP Box", grid_x, top_q, tp_info.get("label", "TP"), tp_info.get("value"), tp_info.get("desc"), "success"
    )
    draw_quadrant(
        "FP Box",
        grid_x + q_w + gap,
        top_q,
        fp_info.get("label", "FP"),
        fp_info.get("value"),
        fp_info.get("desc"),
        "warning",
    )
    draw_quadrant(
        "FN Box",
        grid_x,
        top_q + q_h + 0.15 * sy,
        fn_info.get("label", "FN"),
        fn_info.get("value"),
        fn_info.get("desc"),
        "danger",
    )
    draw_quadrant(
        "TN Box",
        grid_x + q_w + gap,
        top_q + q_h + 0.15 * sy,
        tn_info.get("label", "TN"),
        tn_info.get("value"),
        tn_info.get("desc"),
        "success",
    )

    if has_right_panel:
        rx = grid_x + grid_w + 0.45 * sx
        rw = usable_w - grid_w - 0.45 * sx
        nm = len(metrics)
        metrics_bottom = grid_y
        if nm > 0:
            cols_r = min(nm, 2)
            m_w = (rw - (cols_r - 1) * 0.20 * sx) / cols_r
            m_h = 1.25 * sy
            for i, met in enumerate(metrics[:4]):
                row_i = i // 2
                col_i = i % 2
                mx = rx + col_i * (m_w + 0.20 * sx)
                my = grid_y + row_i * (m_h + 0.15 * sy)
                m_box = slide.shapes.add_shape(
                    MSO_SHAPE.ROUNDED_RECTANGLE, Inches(mx), Inches(my), Inches(m_w), Inches(m_h)
                )
                m_box.name = f"Confusion Metric {i + 1}"
                m_box.fill.solid()
                m_box.fill.fore_color.rgb = tokens["bg"]
                m_box.line.color.rgb = tokens["muted"]
                m_box.line.width = Pt(1.5)

                tf_m = m_box.text_frame
                tf_m.word_wrap = True
                p0 = tf_m.paragraphs[0]
                p0.text = format_value(met.get("label"), "")
                p0.alignment = PP_ALIGN.CENTER
                p0.font.name = fonts["title"]
                p0.font.size = Pt(scale_pt(20, sx, sy, 11))
                p0.font.bold = True
                p0.font.color.rgb = tokens["muted"]

                p1 = tf_m.add_paragraph()
                p1.text = format_value(met.get("value"), "N/A")
                p1.alignment = PP_ALIGN.CENTER
                p1.font.name = fonts["title"]
                p1.font.size = Pt(scale_pt(30, sx, sy, 14))
                p1.font.bold = True
                p1.font.color.rgb = tokens["accent_on_surface"]
                metrics_bottom = max(metrics_bottom, my + m_h)

        if ci and is_present(ci.get("body")):
            ci_y = (metrics_bottom + 0.25 * sy) if nm > 0 else grid_y
            ci_h = max(1.80 * sy, grid_y + avail_h - ci_y)
            c_box = slide.shapes.add_shape(
                MSO_SHAPE.ROUNDED_RECTANGLE, Inches(rx), Inches(ci_y), Inches(rw), Inches(ci_h)
            )
            c_box.name = "Confusion Matrix Insight Box"
            c_box.fill.solid()
            c_box.fill.fore_color.rgb = tokens["bg"]
            c_box.line.color.rgb = tokens["accent"]
            c_box.line.width = Pt(2.0)

            tf_c = c_box.text_frame
            tf_c.word_wrap = True
            p0 = tf_c.paragraphs[0]
            p0.text = format_value(ci.get("title"), "Ghi chú phân tích")
            p0.font.name = fonts["title"]
            p0.font.size = Pt(scale_pt(22, sx, sy, 12))
            p0.font.bold = True
            p0.font.color.rgb = tokens["accent_on_surface"]
            p0.space_after = Pt(6)

            p1 = tf_c.add_paragraph()
            p1.text = format_value(ci.get("body"), "")
            p1.font.name = fonts["body"]
            p1.font.size = Pt(scale_pt(20, sx, sy, 11))
            p1.font.color.rgb = tokens["ink"]

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "confusion_matrix", "computedTotalSamples": computed_total}


def build_native_chart(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build Native PowerPoint Chart slide with optional side interpretation panel."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    categories = data.get("categories") or []
    series_list = data.get("series") or []
    if len(categories) < 1 or len(series_list) < 1:
        raise ValueError("native_chart requires non-empty categories and series.")

    sp = data.get("sidePanel")
    has_side = bool(sp and (is_present(sp.get("header")) or (sp.get("points") or [])))
    has_bottom = is_present(data.get("bottomTakeaway"))

    top_c = ctx["content_top_in"] + 0.05 * sy
    h_c = ctx["h_in"] - top_c - (1.88 * sy if has_bottom else 0.55 * sy)
    chart_w = (10.40 * sx) if has_side else usable_w

    chart_data = CategoryChartData()
    chart_data.categories = [format_value(c) for c in categories]
    for s in series_list:
        vals = s.get("values") or []
        if len(vals) != len(categories):
            raise ValueError(
                f"Series '{s.get('name')}' length ({len(vals)}) does not match categories length ({len(categories)})."
            )
        chart_data.add_series(format_value(s.get("name"), "Series"), vals)

    c_type = data.get("chartType", "line")
    if c_type == "column":
        chart_enum = XL_CHART_TYPE.COLUMN_CLUSTERED
    elif c_type == "bar":
        chart_enum = XL_CHART_TYPE.BAR_CLUSTERED
    else:
        chart_enum = XL_CHART_TYPE.LINE_MARKERS

    chart_shape = slide.shapes.add_chart(
        chart_enum, Inches(margin_x), Inches(top_c), Inches(chart_w), Inches(h_c), chart_data
    )
    chart_shape.name = "Native Vector Chart"
    chart = chart_shape.chart
    chart.has_legend = True
    chart.legend.position = XL_LEGEND_POSITION.TOP
    chart.legend.include_in_layout = False
    chart.legend.font.name = fonts["body"]
    chart.legend.font.size = Pt(scale_pt(16, sx, sy, 10))

    cat_ax = chart.category_axis
    cat_ax.format.line.color.rgb = tokens["muted"]
    cat_ax.tick_labels.font.name = fonts["body"]
    cat_ax.tick_labels.font.size = Pt(scale_pt(16, sx, sy, 10))

    val_ax = chart.value_axis
    val_ax.format.line.color.rgb = tokens["muted"]
    val_ax.tick_labels.font.name = fonts["body"]
    val_ax.tick_labels.font.size = Pt(scale_pt(16, sx, sy, 10))

    if has_side and sp:
        side_x = margin_x + chart_w + 0.40 * sx
        side_w = usable_w - chart_w - 0.40 * sx
        p_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(side_x), Inches(top_c), Inches(side_w), Inches(h_c)
        )
        p_box.name = "Side Analysis Card"
        p_box.fill.solid()
        p_box.fill.fore_color.rgb = tokens["bg"]
        p_box.line.color.rgb = tokens["accent"]
        p_box.line.width = Pt(2.0)

        hdr_h = 0.75 * sy
        h_box = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(side_x), Inches(top_c), Inches(side_w), Inches(hdr_h)
        )
        h_box.name = "Side Analysis Header"
        h_box.fill.solid()
        h_box.fill.fore_color.rgb = tokens["accent"]
        h_box.line.fill.background()
        tf_h = h_box.text_frame
        p_h = tf_h.paragraphs[0]
        p_h.text = format_value(sp.get("header"), "Chart Analysis")
        p_h.alignment = PP_ALIGN.CENTER
        p_h.font.name = fonts["title"]
        p_h.font.size = Pt(scale_pt(22, sx, sy, 12))
        p_h.font.bold = True
        p_h.font.color.rgb = tokens["accent_ink"]

        tb = slide.shapes.add_textbox(
            Inches(side_x + 0.20 * sx),
            Inches(top_c + hdr_h + 0.15 * sy),
            Inches(side_w - 0.40 * sx),
            Inches(h_c - hdr_h - 0.25 * sy),
        )
        tb.name = "Side Analysis Body"
        tf = tb.text_frame
        tf.word_wrap = True
        for idx_pt, pt_item in enumerate(sp.get("points") or []):
            p_t = tf.paragraphs[0] if idx_pt == 0 else tf.add_paragraph()
            r_t = p_t.add_run()
            r_t.text = "• " + format_value(pt_item.get("title"), "") + " "
            r_t.font.name = fonts["title"]
            r_t.font.size = Pt(scale_pt(21, sx, sy, 11))
            r_t.font.bold = True
            r_t.font.color.rgb = tokens["accent_on_surface"]

            r_d = p_t.add_run()
            r_d.text = format_value(pt_item.get("desc"), "")
            r_d.font.name = fonts["body"]
            r_d.font.size = Pt(scale_pt(20, sx, sy, 11))
            r_d.font.color.rgb = tokens["ink"]
            p_t.space_after = Pt(10)

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "native_chart", "seriesCount": len(series_list)}


def build_process_timeline(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build horizontal Process Timeline with circular badges and connector line."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    steps = data.get("steps") or []
    if not steps:
        raise ValueError("steps must contain at least 1 timeline step.")

    has_bottom = is_present(data.get("bottomTakeaway"))
    top_pos = ctx["content_top_in"] + 0.05 * sy
    badge_size = 1.05 * min(sx, sy)
    badge_y = top_pos
    card_y = top_pos + badge_size + 0.25 * sy
    card_h = ctx["h_in"] - card_y - (1.85 * sy if has_bottom else 0.55 * sy)

    n = len(steps)
    gap = 0.35 * sx
    card_w = (usable_w - (n - 1) * gap) / n

    if n > 1:
        line_start_x = margin_x + card_w / 2.0
        line_end_x = margin_x + (n - 1) * (card_w + gap) + card_w / 2.0
        line_y = badge_y + badge_size / 2.0
        conn_line = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            Inches(line_start_x),
            Inches(line_y) - Pt(2),
            Inches(line_end_x - line_start_x),
            Pt(4),
        )
        conn_line.name = "Timeline Connector"
        conn_line.fill.solid()
        conn_line.fill.fore_color.rgb = tokens["accent"]
        conn_line.line.fill.background()

    for i, s in enumerate(steps):
        col_left = margin_x + i * (card_w + gap)
        is_hero = bool(s.get("isHero", False))

        badge_x = col_left + (card_w - badge_size) / 2.0
        badge = slide.shapes.add_shape(
            MSO_SHAPE.OVAL, Inches(badge_x), Inches(badge_y), Inches(badge_size), Inches(badge_size)
        )
        badge.name = f"Timeline Badge {i + 1}"
        badge.fill.solid()
        if is_hero:
            badge.fill.fore_color.rgb = tokens["success_border"]
            badge.line.color.rgb = tokens["success_ink"]
            badge.line.width = Pt(3.0)
        else:
            badge.fill.fore_color.rgb = tokens["accent"]
            badge.line.color.rgb = tokens["bg"]
            badge.line.width = Pt(2.0)

        tf_badge = badge.text_frame
        tf_badge.word_wrap = False
        p_badge = tf_badge.paragraphs[0]
        p_badge.text = format_value(s.get("stepNumber"), str(i + 1))
        p_badge.alignment = PP_ALIGN.CENTER
        p_badge.font.name = fonts["title"]
        p_badge.font.size = Pt(scale_pt(24, sx, sy, 12))
        p_badge.font.bold = True
        p_badge.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF) if is_hero else tokens["accent_ink"]

        card = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(col_left), Inches(card_y), Inches(card_w), Inches(card_h)
        )
        card.name = f"Timeline Card {i + 1}"
        card.fill.solid()
        if is_hero:
            card.fill.fore_color.rgb = tokens["success_bg"]
            card.line.color.rgb = tokens["success_border"]
            card.line.width = Pt(3.0)
            title_col = tokens["success_ink"]
        else:
            card.fill.fore_color.rgb = tokens["bg"]
            card.line.color.rgb = tokens["muted"]
            card.line.width = Pt(1.5)
            title_col = tokens["accent_on_surface"]

        tb = slide.shapes.add_textbox(
            Inches(col_left + 0.22 * sx),
            Inches(card_y + 0.25 * sy),
            Inches(card_w - 0.44 * sx),
            Inches(card_h - 0.50 * sy),
        )
        tb.name = f"Timeline Body {i + 1}"
        tf = tb.text_frame
        tf.word_wrap = True

        p_title = tf.paragraphs[0]
        p_title.text = format_value(s.get("label", s.get("title")), f"Step {i + 1}")
        p_title.font.name = fonts["title"]
        p_title.font.size = Pt(scale_pt(23, sx, sy, 12))
        p_title.font.bold = True
        p_title.font.color.rgb = title_col
        p_title.space_after = Pt(8)

        p_desc = tf.add_paragraph()
        p_desc.text = format_value(s.get("description", s.get("desc")), "")
        p_desc.font.name = fonts["body"]
        p_desc.font.size = Pt(scale_pt(21, sx, sy, 11))
        p_desc.font.color.rgb = tokens["ink"]

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"], prefix="Lộ trình:")

    return {"layout": "process_timeline", "stepsRendered": n}


def build_swot_matrix(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build 2x2 SWOT Matrix slide with semantic quadrant styling."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    has_bottom = is_present(data.get("bottomTakeaway"))
    grid_top = ctx["content_top_in"] + 0.05 * sy
    avail_h = ctx["h_in"] - grid_top - (1.88 * sy if has_bottom else 0.55 * sy)
    gap_x = 0.40 * sx
    gap_y = 0.25 * sy
    col_w = (usable_w - gap_x) / 2.0
    row_h = (avail_h - gap_y) / 2.0

    x1 = margin_x
    x2 = margin_x + col_w + gap_x
    y1 = grid_top
    y2 = grid_top + row_h + gap_y

    quads = [
        ("S", "S • STRENGTHS (ĐIỂM MẠNH)", data.get("strengths") or [], x1, y1, "success"),
        ("W", "W • WEAKNESSES (ĐIỂM YẾU)", data.get("weaknesses") or [], x2, y1, "danger"),
        ("O", "O • OPPORTUNITIES (CƠ HỘI)", data.get("opportunities") or [], x1, y2, "info"),
        ("T", "T • THREATS (THÁCH THỨC)", data.get("threats") or [], x2, y2, "warning"),
    ]

    for q_id, q_title, bullets, qx, qy, status_key in quads:
        if status_key == "info":
            bg_c, border_c, hdr_c = tokens["info_bg"], tokens["info_border"], tokens["info_ink"]
        else:
            bg_c, border_c, hdr_c = _status_style(status_key, tokens)

        card = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(qx), Inches(qy), Inches(col_w), Inches(row_h)
        )
        card.name = f"SWOT {q_id} Card"
        card.fill.solid()
        card.fill.fore_color.rgb = bg_c
        card.line.color.rgb = border_c
        card.line.width = Pt(2.0)

        hdr_h = 0.65 * sy
        hdr = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(qx), Inches(qy), Inches(col_w), Inches(hdr_h)
        )
        hdr.name = f"SWOT {q_id} Header"
        hdr.fill.solid()
        hdr.fill.fore_color.rgb = border_c
        hdr.line.fill.background()
        tf_h = hdr.text_frame
        p_h = tf_h.paragraphs[0]
        p_h.text = q_title
        p_h.alignment = PP_ALIGN.CENTER
        p_h.font.name = fonts["title"]
        p_h.font.size = Pt(scale_pt(21, sx, sy, 12))
        p_h.font.bold = True
        p_h.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A) if status_key == "warning" else RGBColor(0xFF, 0xFF, 0xFF)

        tb = slide.shapes.add_textbox(
            Inches(qx + 0.25 * sx),
            Inches(qy + hdr_h + 0.10 * sy),
            Inches(col_w - 0.50 * sx),
            Inches(row_h - hdr_h - 0.15 * sy),
        )
        tb.name = f"SWOT {q_id} Body"
        tf = tb.text_frame
        tf.word_wrap = True
        for b_idx, bullet in enumerate(bullets[:4]):
            p_b = tf.paragraphs[0] if b_idx == 0 else tf.add_paragraph()
            r_dot = p_b.add_run()
            r_dot.text = "• "
            r_dot.font.name = fonts["title"]
            r_dot.font.size = Pt(scale_pt(21, sx, sy, 11))
            r_dot.font.bold = True
            r_dot.font.color.rgb = hdr_c

            r_txt = p_b.add_run()
            r_txt.text = format_value(bullet, "")
            r_txt.font.name = fonts["body"]
            r_txt.font.size = Pt(scale_pt(20, sx, sy, 11))
            r_txt.font.color.rgb = tokens["ink"]
            p_b.space_after = Pt(5)

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"], prefix="Chiến lược:")

    return {"layout": "swot_matrix"}


def _safe_fetch_avatar(avatar_url: str, max_bytes: int = 5 * 1024 * 1024) -> str | None:
    """Safely fetch http/https avatar image into a temporary file, or resolve existing local file."""
    parsed = urllib.parse.urlparse(avatar_url)
    if parsed.scheme in ("http", "https"):
        req = urllib.request.Request(avatar_url, headers={"User-Agent": "canva-mcp-pro/4.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            chunk = resp.read(max_bytes + 1)
            if len(chunk) > max_bytes:
                return None
            fd, tmp_path = tempfile.mkstemp(prefix="avatar_", suffix=".png")
            os.close(fd)
            Path(tmp_path).write_bytes(chunk)
            return tmp_path
    return None


def build_team_grid(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build Team Grid slide with circular avatar mask or initials badge."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    margin_x, usable_w = ctx["margin_x"], ctx["usable_w"]

    members = data.get("members") or []
    if not members:
        raise ValueError("members must contain at least 1 team member.")

    m_count = len(members)
    if m_count <= 3:
        num_rows, num_cols = 1, m_count
    elif m_count == 4:
        num_rows, num_cols = 2, 2
    else:
        num_rows, num_cols = 2, 3

    has_bottom = is_present(data.get("bottomTakeaway"))
    grid_top = ctx["content_top_in"] + 0.05 * sy
    avail_h = ctx["h_in"] - grid_top - (1.88 * sy if has_bottom else 0.55 * sy)
    col_gap = 0.40 * sx
    row_gap = 0.25 * sy if num_rows > 1 else 0.0
    card_w = (usable_w - (num_cols - 1) * col_gap) / num_cols
    card_h = (avail_h - (num_rows - 1) * row_gap) / num_rows
    avatar_size = min(1.25 * min(sx, sy), card_h * 0.55)

    for idx_m, m in enumerate(members[:6]):
        r_idx = idx_m // num_cols
        c_idx = idx_m % num_cols
        col_x = margin_x + c_idx * (card_w + col_gap)
        row_y = grid_top + r_idx * (card_h + row_gap)

        card = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(col_x), Inches(row_y), Inches(card_w), Inches(card_h)
        )
        card.name = f"Team Card {idx_m + 1}"
        card.fill.solid()
        card.fill.fore_color.rgb = tokens["bg"]
        card.line.color.rgb = tokens["accent"]
        card.line.width = Pt(2.0)

        av_x = col_x + 0.28 * sx
        av_y = row_y + 0.28 * sy

        avatar_placed = False
        avatar_url = m.get("avatarUrl")
        if avatar_url and not data.get("offlineOnly", False):
            tmp_av: str | None = None
            try:
                tmp_av = _safe_fetch_avatar(str(avatar_url))
                if tmp_av:
                    pic = slide.shapes.add_picture(
                        tmp_av, Inches(av_x), Inches(av_y), Inches(avatar_size), Inches(avatar_size)
                    )
                    spPr = pic._element.spPr
                    geom = spPr.find("{http://schemas.openxmlformats.org/drawingml/2006/main}prstGeom")
                    if geom is not None:
                        geom.attrib["prst"] = "ellipse"
                    ring = slide.shapes.add_shape(
                        MSO_SHAPE.OVAL, Inches(av_x), Inches(av_y), Inches(avatar_size), Inches(avatar_size)
                    )
                    ring.fill.background()
                    ring.line.color.rgb = tokens["secondary"]
                    ring.line.width = Pt(2.0)
                    avatar_placed = True
            except Exception:
                avatar_placed = False
            finally:
                if tmp_av:
                    Path(tmp_av).unlink(missing_ok=True)

        if not avatar_placed:
            name_str = format_value(m.get("name"), "?")
            parts = [part for part in name_str.split() if part]
            initials = (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")) if parts else "?"
            badge = slide.shapes.add_shape(
                MSO_SHAPE.OVAL, Inches(av_x), Inches(av_y), Inches(avatar_size), Inches(avatar_size)
            )
            badge.name = f"Team Initials {idx_m + 1}"
            badge.fill.solid()
            badge.fill.fore_color.rgb = tokens["accent"]
            badge.line.color.rgb = tokens["secondary"]
            badge.line.width = Pt(2.0)
            tf_b = badge.text_frame
            p_b = tf_b.paragraphs[0]
            p_b.text = initials.upper()
            p_b.alignment = PP_ALIGN.CENTER
            p_b.font.name = fonts["title"]
            p_b.font.size = Pt(scale_pt(22, sx, sy, 12))
            p_b.font.bold = True
            p_b.font.color.rgb = tokens["accent_ink"]

        info_x = av_x + avatar_size + 0.22 * sx
        info_w = card_w - (avatar_size + 0.70 * sx)
        info_box = slide.shapes.add_textbox(
            Inches(info_x), Inches(row_y + 0.22 * sy), Inches(info_w), Inches(card_h - 0.44 * sy)
        )
        info_box.name = f"Team Info {idx_m + 1}"
        tf_info = info_box.text_frame
        tf_info.word_wrap = True

        p_name = tf_info.paragraphs[0]
        p_name.text = format_value(m.get("name"), "Member")
        p_name.font.name = fonts["title"]
        p_name.font.size = Pt(scale_pt(23, sx, sy, 12))
        p_name.font.bold = True
        p_name.font.color.rgb = tokens["accent_on_surface"]
        p_name.space_after = Pt(4)

        p_role = tf_info.add_paragraph()
        p_role.text = format_value(m.get("role"), "")
        p_role.font.name = fonts["title"]
        p_role.font.size = Pt(scale_pt(20, sx, sy, 11))
        p_role.font.bold = True
        p_role.font.color.rgb = tokens["muted"]
        p_role.space_after = Pt(6)

        if is_present(m.get("bio")):
            p_bio = tf_info.add_paragraph()
            p_bio.text = format_value(m.get("bio"), "")
            p_bio.font.name = fonts["body"]
            p_bio.font.size = Pt(scale_pt(19, sx, sy, 10))
            p_bio.font.color.rgb = tokens["ink"]

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data["bottomTakeaway"])

    return {"layout": "team_grid", "membersRendered": min(m_count, 6)}


def build_cover_slide(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    """Build Cover slide without auto-injecting hardcoded presenter, org, or meta tags."""
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens, include_header=False)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]

    # Clean geometric top accent strip
    strip = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(ctx["w_in"]), Inches(0.22 * sy)
    )
    strip.name = "Cover Top Accent"
    strip.fill.solid()
    strip.fill.fore_color.rgb = tokens["accent"]
    strip.line.fill.background()

    title_box = slide.shapes.add_textbox(
        Inches(1.40 * sx), Inches(2.00 * sy), Inches(ctx["w_in"] - 2.80 * sx), Inches(3.20 * sy)
    )
    title_box.name = "Cover Title Box"
    tf_title = title_box.text_frame
    tf_title.word_wrap = True
    p_title = tf_title.paragraphs[0]
    p_title.text = format_value(data.get("title"), "Untitled Presentation")
    p_title.font.name = fonts["title"]
    p_title.font.size = Pt(scale_pt(44, sx, sy, 24))
    p_title.font.bold = True
    p_title.font.color.rgb = tokens["accent_on_surface"]
    p_title.space_after = Pt(12)

    if is_present(data.get("subtitle")):
        p_sub = tf_title.add_paragraph()
        p_sub.text = format_value(data.get("subtitle"))
        p_sub.font.name = fonts["body"]
        p_sub.font.size = Pt(scale_pt(26, sx, sy, 14))
        p_sub.font.color.rgb = tokens["muted"]

    presenter = format_value(data.get("presenter"), "")
    department = format_value(data.get("department"), "")
    meta_tags = [str(t).strip() for t in (data.get("metaTags") or []) if is_present(t)]

    if presenter or department or meta_tags:
        card_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(1.40 * sx),
            Inches(6.40 * sy),
            Inches(ctx["w_in"] - 2.80 * sx),
            Inches(2.50 * sy),
        )
        card_box.name = "Cover Metadata Card"
        card_box.fill.solid()
        card_box.fill.fore_color.rgb = tokens["bg"]
        card_box.line.color.rgb = tokens["accent"]
        card_box.line.width = Pt(2.0)

        tf_c = card_box.text_frame
        tf_c.word_wrap = True
        first = True

        def add_meta(txt: str, pt: float, bold: bool, color: RGBColor):
            nonlocal first
            p = tf_c.paragraphs[0] if first else tf_c.add_paragraph()
            first = False
            p.text = txt
            p.font.name = fonts["title"] if bold else fonts["body"]
            p.font.size = Pt(scale_pt(pt, sx, sy, 12))
            p.font.bold = bold
            p.font.color.rgb = color
            p.space_after = Pt(6)

        if presenter:
            add_meta(presenter, 28, True, tokens["accent_on_surface"])
        if department:
            add_meta(department, 22, False, tokens["ink"])
        if meta_tags:
            add_meta("  |  ".join(meta_tags), 20, False, tokens["muted"])

    return {"layout": "cover"}


LAYOUT_BUILDERS = {
    "kpi_dashboard": build_kpi_dashboard,
    "card_comparison": build_card_comparison,
    "split_architecture": build_split_architecture,
    "pipeline_flow": build_pipeline_slide,
    "confusion_matrix": build_confusion_matrix,
    "native_chart": build_native_chart,
    "process_timeline": build_process_timeline,
    "swot_matrix": build_swot_matrix,
    "team_grid": build_team_grid,
    "cover": build_cover_slide,
}
