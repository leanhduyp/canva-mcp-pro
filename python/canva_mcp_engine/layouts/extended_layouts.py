"""15 additional structurally distinct slide layout builders (Layouts 02-03, 13-25) powered by GeometryEngine."""

from __future__ import annotations

from typing import Any

from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

from ..core.geometry import (
    LayoutRectTracker,
    Rect,
    fit_font_size,
    grid_columns,
    grid_rows,
)
from ..core.palette import resolve_palette_tokens
from ..core.slide_base import (
    add_bottom_banner,
    add_fitted_picture,
    add_line_connector,
    add_native_chart_frame,
    add_native_table,
    format_value,
    get_content_rect,
    is_present,
    scale_pt,
    setup_slide_canvas,
)


def _new_card(
    slide,
    tracker: LayoutRectTracker,
    rect: Rect,
    tokens: dict[str, Any],
    *,
    name: str,
    fill_rgb: RGBColor | None = None,
    border_rgb: RGBColor | None = None,
    rounded: bool = True,
    line_pt: float = 1.5,
    text: str = "",
    font_pt: float = 14.0,
    check_overflow: bool = True,
):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(
        shape_type,
        Inches(rect.x),
        Inches(rect.y),
        Inches(rect.w),
        Inches(rect.h),
    )
    sh.name = name
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill_rgb or tokens["bg"]
    if border_rgb is not None:
        sh.line.color.rgb = border_rgb
        sh.line.width = Pt(line_pt)
    else:
        sh.line.fill.background()
    tracker.add(rect, text=text, font_pt=font_pt, check_overflow=check_overflow)
    return sh


def _add_card_paragraphs(
    shape,
    items: list[tuple[str, float, bool, RGBColor]],
    font_title: str,
    font_body: str,
    *,
    align: PP_ALIGN = PP_ALIGN.LEFT,
    space_after_pt: float = 4.0,
    anchor: MSO_ANCHOR = MSO_ANCHOR.TOP,
) -> None:
    tf = shape.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    first = True
    for txt, pt_size, is_bold, col in items:
        if not is_present(txt):
            continue
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.text = str(txt)
        p.alignment = align
        p.font.name = font_title if is_bold else font_body
        p.font.size = Pt(pt_size)
        p.font.bold = is_bold
        p.font.color.rgb = col
        p.space_after = Pt(space_after_pt)


# 02. Table of Contents — Vertical Accent Rail + Indexed Rows + Optional Summary Sidebar
def build_table_of_contents(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    raw_sections = data.get("sections") or data.get("items") or []
    if not raw_sections:
        raise ValueError("table_of_contents requires non-empty 'sections' or 'items'.")

    sections: list[dict[str, str]] = []
    for idx, entry in enumerate(raw_sections, start=1):
        if isinstance(entry, dict):
            num = format_value(entry.get("number"), f"{idx:02d}")
            title = format_value(entry.get("title") or entry.get("label"), f"Section {idx}")
            desc = format_value(entry.get("description") or entry.get("desc"), "")
            dur = format_value(entry.get("duration"), "")
        else:
            num = f"{idx:02d}"
            title = format_value(entry, f"Section {idx}")
            desc, dur = "", ""
        sections.append({"num": num, "title": title, "desc": desc, "dur": dur})

    summary_note = format_value(data.get("summaryNote"), "")
    if summary_note:
        cols = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.68, 0.32], labels=["toc_list", "toc_aside"])
        list_rect, aside_rect = cols[0], cols[1]
    else:
        list_rect, aside_rect = area, None

    # Left vertical editorial bar inside list zone
    rail = Rect(list_rect.x, list_rect.y, 0.14 * sx, list_rect.h, label="toc_rail")
    _new_card(slide, tracker, rail, tokens, name="TOC Accent Rail", fill_rgb=tokens["accent"], rounded=False, check_overflow=False)

    inner_list = Rect(
        list_rect.x + 0.30 * sx,
        list_rect.y,
        max(2.0, list_rect.w - 0.30 * sx),
        list_rect.h,
        label="toc_rows",
    )

    if len(sections) > 6 and aside_rect is None:
        half = (len(sections) + 1) // 2
        col_rects = grid_columns(inner_list, 2, gap_x=0.40 * sx, labels=["toc_col1", "toc_col2"])
        groups = [(col_rects[0], sections[:half]), (col_rects[1], sections[half:])]
    else:
        groups = [(inner_list, sections[:8])]

    for col_box, chunk in groups:
        row_boxes = grid_rows(col_box, len(chunk), gap_y=0.14 * sy)
        for row_box, sec in zip(row_boxes, chunk):
            badge_w = min(0.85 * sx, row_box.h * 1.15)
            badge_rect = Rect(row_box.x, row_box.y + 0.04 * sy, badge_w, max(0.35, row_box.h - 0.08 * sy), label=f"toc_num_{sec['num']}")
            badge = _new_card(
                slide,
                tracker,
                badge_rect,
                tokens,
                name=f"TOC Number {sec['num']}",
                fill_rgb=tokens["accent"],
                rounded=True,
                text=sec["num"],
                font_pt=scale_pt(18, sx, sy, 11),
            )
            _add_card_paragraphs(
                badge,
                [(sec["num"], scale_pt(18, sx, sy, 11), True, tokens["accent_ink"])],
                fonts["title"],
                fonts["body"],
                align=PP_ALIGN.CENTER,
                space_after_pt=0,
                anchor=MSO_ANCHOR.MIDDLE,
            )

            text_rect = Rect(
                badge_rect.right + 0.22 * sx,
                row_box.y,
                max(1.2, row_box.w - badge_w - 0.22 * sx),
                row_box.h,
                label=f"toc_text_{sec['num']}",
            )
            header_line = f"{sec['title']}" + (f"  ({sec['dur']})" if sec["dur"] else "")
            combined_txt = header_line + (f"\n{sec['desc']}" if sec["desc"] else "")
            title_pt = fit_font_size(combined_txt, text_rect.w, text_rect.h, base_pt=scale_pt(18, sx, sy, 12), min_pt=10.5)
            body_pt = max(10.0, round(title_pt - 3.0, 1))
            tb = _new_card(
                slide,
                tracker,
                text_rect,
                tokens,
                name=f"TOC Row {sec['num']}",
                fill_rgb=tokens["surface"],
                border_rgb=tokens["muted"],
                rounded=False,
                line_pt=0.75,
                text=combined_txt,
                font_pt=title_pt,
            )
            _add_card_paragraphs(
                tb,
                [
                    (header_line, title_pt, True, tokens["ink"]),
                    (sec["desc"], body_pt, False, tokens["muted"]),
                ],
                fonts["title"],
                fonts["body"],
                space_after_pt=2.0,
                anchor=MSO_ANCHOR.MIDDLE,
            )

    if aside_rect is not None:
        note_pt = fit_font_size(summary_note, aside_rect.w, aside_rect.h - 0.6 * sy, base_pt=scale_pt(17, sx, sy, 11), min_pt=10.5)
        aside = _new_card(
            slide,
            tracker,
            aside_rect,
            tokens,
            name="TOC Summary Aside",
            fill_rgb=tokens["bg"],
            border_rgb=tokens["accent"],
            rounded=True,
            line_pt=1.5,
            text=summary_note,
            font_pt=note_pt,
        )
        _add_card_paragraphs(
            aside,
            [
                ("SCOPE & STRUCTURE", scale_pt(14, sx, sy, 10), True, tokens["accent_on_surface"]),
                (summary_note, note_pt, False, tokens["ink"]),
            ],
            fonts["title"],
            fonts["body"],
            space_after_pt=8.0,
        )

    return {"layout": "table_of_contents", "sectionCount": len(sections), "geometry": tracker.validate().to_dict()}


# 03. Section Divider — Full-Height Bold Left Panel + Clean Asymmetric Title Canvas
def build_section_divider(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens, include_header=False)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    w_in, h_in = ctx["w_in"], ctx["h_in"]
    tracker = LayoutRectTracker(w_in, h_in, safe_margin_x=0.0, safe_margin_y=0.0)

    sec_num = format_value(data.get("sectionNumber") or data.get("number"), "01")
    sec_title = format_value(data.get("title"), "Section")
    sec_sub = format_value(data.get("subtitle") or data.get("subtitleContext"), "")

    left_w = 0.37 * w_in
    band_rect = Rect(0.0, 0.0, left_w, h_in, label="section_left_band")
    band = _new_card(
        slide,
        tracker,
        band_rect,
        tokens,
        name="Section Divider Accent Band",
        fill_rgb=tokens["accent"],
        rounded=False,
        text=sec_num,
        font_pt=scale_pt(96, sx, sy, 48),
    )
    _add_card_paragraphs(
        band,
        [("SECTION", scale_pt(18, sx, sy, 11), True, tokens["accent_ink"]), (sec_num, scale_pt(112, sx, sy, 48), True, tokens["accent_ink"])],
        fonts["title"],
        fonts["body"],
        align=PP_ALIGN.CENTER,
        space_after_pt=6.0,
        anchor=MSO_ANCHOR.MIDDLE,
    )

    title_rect = Rect(left_w + 1.0 * sx, 2.8 * sy, w_in - left_w - 1.8 * sx, 3.0 * sy, label="section_title")
    t_pt = fit_font_size(sec_title, title_rect.w, title_rect.h, base_pt=scale_pt(46, sx, sy, 22), min_pt=20.0)
    t_box = slide.shapes.add_textbox(Inches(title_rect.x), Inches(title_rect.y), Inches(title_rect.w), Inches(title_rect.h))
    t_box.name = "Section Divider Title"
    tracker.add(title_rect, text=sec_title, font_pt=t_pt)
    _add_card_paragraphs(
        t_box,
        [(sec_title, t_pt, True, tokens["ink"])],
        fonts["title"],
        fonts["body"],
        anchor=MSO_ANCHOR.BOTTOM,
    )

    rule_rect = Rect(left_w + 1.0 * sx, title_rect.bottom + 0.18 * sy, 2.8 * sx, 0.08 * sy, label="section_rule")
    _new_card(slide, tracker, rule_rect, tokens, name="Section Accent Rule", fill_rgb=tokens["secondary"], rounded=False, check_overflow=False)

    if sec_sub:
        sub_rect = Rect(left_w + 1.0 * sx, rule_rect.bottom + 0.35 * sy, title_rect.w, 3.0 * sy, label="section_subtitle")
        s_pt = fit_font_size(sec_sub, sub_rect.w, sub_rect.h, base_pt=scale_pt(22, sx, sy, 12), min_pt=12.0)
        s_box = slide.shapes.add_textbox(Inches(sub_rect.x), Inches(sub_rect.y), Inches(sub_rect.w), Inches(sub_rect.h))
        s_box.name = "Section Divider Subtitle"
        tracker.add(sub_rect, text=sec_sub, font_pt=s_pt)
        _add_card_paragraphs(
            s_box,
            [(sec_sub, s_pt, False, tokens["muted"])],
            fonts["title"],
            fonts["body"],
            anchor=MSO_ANCHOR.TOP,
        )

    return {"layout": "section_divider", "sectionNumber": sec_num, "geometry": tracker.validate().to_dict()}


# 13. Problem Statement — Causal Gap Header + Evidence Pillars + Objective Band
def build_problem_statement(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    gap_text = format_value(data.get("gapStatement") or data.get("problemStatement"), "")
    pillars = data.get("evidencePillars") or data.get("pillars") or []
    goal_text = format_value(data.get("researchObjective") or data.get("bottomTakeaway"), "")
    if not gap_text and not pillars:
        raise ValueError("problem_statement requires 'gapStatement' or 'evidencePillars'.")

    ratios = [0.24, 0.56, 0.20] if goal_text else [0.28, 0.72]
    bands = grid_rows(area, len(ratios), gap_y=0.25 * sy, ratios=ratios)

    gap_pt = fit_font_size(gap_text or "Core Problem", bands[0].w, bands[0].h - 0.35 * sy, base_pt=scale_pt(20, sx, sy, 12), min_pt=11.0)
    gap_card = _new_card(
        slide,
        tracker,
        bands[0],
        tokens,
        name="Core Problem Statement",
        fill_rgb=tokens["danger_bg"],
        border_rgb=tokens["danger_border"],
        text=gap_text,
        font_pt=gap_pt,
    )
    _add_card_paragraphs(
        gap_card,
        [("CORE PROBLEM / RESEARCH GAP", scale_pt(13, sx, sy, 10), True, tokens["danger_ink"]), (gap_text, gap_pt, True, tokens["ink"])],
        fonts["title"],
        fonts["body"],
        space_after_pt=4.0,
    )

    if pillars:
        col_rects = grid_columns(bands[1], len(pillars), gap_x=0.35 * sx)
        for idx, (col_r, pil) in enumerate(zip(col_rects, pillars), start=1):
            p_lbl = format_value(pil.get("label") or pil.get("title"), f"Factor {idx}")
            p_val = format_value(pil.get("value"), "")
            p_det = format_value(pil.get("detail") or pil.get("desc"), "")
            full_t = "\n".join(x for x in [p_lbl, p_val, p_det] if x)
            det_pt = fit_font_size(full_t, col_r.w, col_r.h - 0.3 * sy, base_pt=scale_pt(16, sx, sy, 11), min_pt=10.5)
            card = _new_card(
                slide,
                tracker,
                col_r,
                tokens,
                name=f"Evidence Pillar {idx}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["muted"],
                text=full_t,
                font_pt=det_pt,
            )
            paras: list[tuple[str, float, bool, RGBColor]] = [
                (p_lbl, scale_pt(16, sx, sy, 11), True, tokens["accent_on_surface"]),
            ]
            if p_val != "":
                paras.append((p_val, scale_pt(28, sx, sy, 15), True, tokens["ink"]))
            paras.append((p_det, det_pt, False, tokens["ink"]))
            _add_card_paragraphs(card, paras, fonts["title"], fonts["body"], space_after_pt=6.0)

            if idx < len(col_rects):
                next_r = col_rects[idx]
                add_line_connector(
                    slide,
                    col_r.right + 0.04 * sx,
                    col_r.center_y,
                    next_r.x - 0.04 * sx,
                    next_r.center_y,
                    tokens["secondary"],
                    width_pt=2.25,
                    name=f"Problem Causal Link {idx}",
                )

    if goal_text and len(bands) >= 3:
        obj_pt = fit_font_size(goal_text, bands[2].w, bands[2].h - 0.25 * sy, base_pt=scale_pt(18, sx, sy, 11), min_pt=10.5)
        obj_card = _new_card(
            slide,
            tracker,
            bands[2],
            tokens,
            name="Research Objective",
            fill_rgb=tokens["success_bg"],
            border_rgb=tokens["success_border"],
            text=goal_text,
            font_pt=obj_pt,
        )
        _add_card_paragraphs(
            obj_card,
            [("OBJECTIVE / TARGET OUTCOME", scale_pt(13, sx, sy, 10), True, tokens["success_ink"]), (goal_text, obj_pt, True, tokens["ink"])],
            fonts["title"],
            fonts["body"],
            space_after_pt=3.0,
        )

    return {"layout": "problem_statement", "pillarCount": len(pillars), "geometry": tracker.validate().to_dict()}


# 14. Research Methodology — Top Stage Flow + Bottom Protocol Table & Criteria Split
def build_research_methodology(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.42)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    stages = data.get("stages") or []
    params = data.get("parameters") or []
    criteria = data.get("criteria") or []
    if not stages and not params and not criteria:
        raise ValueError("research_methodology requires at least one of 'stages', 'parameters', or 'criteria'.")

    top_band, bottom_band = grid_rows(area, 2, gap_y=0.28 * sy, ratios=[0.36, 0.64])

    if stages:
        step_gap = 0.42 * sx
        stage_cols = grid_columns(top_band, len(stages), gap_x=step_gap)
        for idx, (srect, st) in enumerate(zip(stage_cols, stages), start=1):
            st_num = format_value(st.get("step"), str(idx))
            st_title = format_value(st.get("title"), f"Stage {idx}")
            st_det = format_value(st.get("detail") or st.get("desc"), "")
            txt = f"{st_num}. {st_title}\n{st_det}"
            s_pt = fit_font_size(txt, srect.w, srect.h - 0.16 * sy, base_pt=scale_pt(14, sx, sy, 10), min_pt=9.5)
            card = _new_card(
                slide,
                tracker,
                srect,
                tokens,
                name=f"Methodology Stage {idx}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["accent"],
                text=txt,
                font_pt=s_pt,
            )
            _add_card_paragraphs(
                card,
                [(f"{st_num}. {st_title}", max(11.0, s_pt + 1.5), True, tokens["accent_on_surface"]), (st_det, s_pt, False, tokens["ink"])],
                fonts["title"],
                fonts["body"],
            )
            if idx < len(stage_cols):
                arrow_r = Rect(srect.right + 0.08 * sx, srect.center_y - 0.16 * sy, step_gap - 0.16 * sx, 0.32 * sy, label=f"method_arrow_{idx}")
                arr = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(arrow_r.x), Inches(arrow_r.y), Inches(arrow_r.w), Inches(arrow_r.h))
                arr.name = f"Stage Arrow {idx}"
                arr.fill.solid()
                arr.fill.fore_color.rgb = tokens["secondary"]
                arr.line.fill.background()
                tracker.add(arrow_r, check_overflow=False)

    left_b, right_b = grid_columns(bottom_band, 2, gap_x=0.35 * sx, ratios=[0.57, 0.43])

    if params:
        if isinstance(params, dict) and "headers" in params:
            headers = [str(h) for h in params["headers"]]
            rows = params.get("rows") or []
        else:
            headers = ["Parameter", "Specification / Value", "Unit"]
            rows = [[p.get("name"), p.get("value"), p.get("unit")] for p in params]
        add_native_table(slide, left_b, headers, rows, tokens, fonts, name="Methodology Parameters Table")
        tracker.add(left_b, check_overflow=False)

    crit_lines = [format_value(c, "") for c in criteria if is_present(c)]
    crit_text = "\n".join(f"• {c}" for c in crit_lines) if crit_lines else "No additional exclusion criteria specified."
    c_pt = fit_font_size(crit_text, right_b.w, right_b.h - 0.45 * sy, base_pt=scale_pt(15, sx, sy, 10.5), min_pt=10.0)
    crit_card = _new_card(
        slide,
        tracker,
        right_b,
        tokens,
        name="Inclusion & Study Design Criteria",
        fill_rgb=tokens["bg"],
        border_rgb=tokens["muted"],
        text=crit_text,
        font_pt=c_pt,
    )
    _add_card_paragraphs(
        crit_card,
        [("DESIGN & EVALUATION PROTOCOL", scale_pt(14, sx, sy, 10.5), True, tokens["accent_on_surface"]), (crit_text, c_pt, False, tokens["ink"])],
        fonts["title"],
        fonts["body"],
        space_after_pt=6.0,
    )

    return {"layout": "research_methodology", "stageCount": len(stages), "geometry": tracker.validate().to_dict()}


# 15. Dataset Overview — Stat KPI Stack (36%) + Native Schema Table (61%)
def build_dataset_overview(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    stats = data.get("summaryStats") or []
    cols = data.get("columns") or []
    schema_table = data.get("schemaTable")
    if not stats and not cols and not schema_table:
        raise ValueError("dataset_overview requires 'summaryStats' or 'columns'/'schemaTable'.")

    left_zone, right_zone = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.35, 0.65])

    if stats:
        tile_rects = grid_rows(left_zone, len(stats[:5]), gap_y=0.16 * sy)
        for idx, (tr, st) in enumerate(zip(tile_rects, stats[:5]), start=1):
            lbl = format_value(st.get("label"), f"Metric {idx}")
            val = format_value(st.get("value"), "N/A")
            unit = format_value(st.get("unit"), "")
            full = f"{lbl}: {val} {unit}".strip()
            v_pt = fit_font_size(val + (" " + unit if unit else ""), tr.w, tr.h * 0.55, base_pt=scale_pt(26, sx, sy, 14), min_pt=12.0)
            card = _new_card(
                slide,
                tracker,
                tr,
                tokens,
                name=f"Dataset Stat Tile {idx}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["accent"] if idx == 1 else tokens["muted"],
                text=full,
                font_pt=v_pt,
            )
            _add_card_paragraphs(
                card,
                [
                    (lbl.upper(), scale_pt(12, sx, sy, 9.5), True, tokens["muted"]),
                    (f"{val}" + (f" {unit}" if unit else ""), v_pt, True, tokens["accent_on_surface"]),
                ],
                fonts["title"],
                fonts["body"],
                space_after_pt=2.0,
                anchor=MSO_ANCHOR.MIDDLE,
            )

    if schema_table:
        headers = [str(h) for h in schema_table["headers"]]
        rows = schema_table["rows"]
    else:
        headers = ["Column", "Type", "Non-Null", "Summary", "Unit"]
        rows = [
            [c.get("name"), c.get("dtype"), c.get("nonNull"), c.get("summary"), c.get("unit")]
            for c in cols
        ]

    if headers and rows:
        add_native_table(slide, right_zone, headers, rows, tokens, fonts, name="Dataset Schema Table")
        tracker.add(right_zone, check_overflow=False)

    return {"layout": "dataset_overview", "statCount": len(stats), "columnRowCount": len(rows) if rows else 0, "geometry": tracker.validate().to_dict()}


# 16. Exploratory Data Analysis — Native Chart/Stats Table (58%) + Anomaly/Distribution Callouts (39%)
def build_eda_summary(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    chart_data = data.get("chartData")
    stats_table = data.get("statsTable")
    findings = data.get("findings") or []
    if not chart_data and not stats_table and not findings:
        raise ValueError("exploratory_data_analysis requires 'chartData', 'statsTable', or 'findings'.")

    left_zone, right_zone = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.58, 0.42])

    if chart_data and chart_data.get("categories") and chart_data.get("series"):
        add_native_chart_frame(
            slide,
            left_zone,
            chart_data.get("chartType", "column"),
            chart_data["categories"],
            chart_data["series"],
            tokens,
            fonts,
            chart_title=format_value(chart_data.get("chartTitle"), ""),
        )
        tracker.add(left_zone, check_overflow=False)
    elif stats_table:
        add_native_table(
            slide,
            left_zone,
            [str(h) for h in stats_table["headers"]],
            stats_table["rows"],
            tokens,
            fonts,
            name="EDA Summary Statistics Table",
        )
        tracker.add(left_zone, check_overflow=False)

    if findings:
        f_rects = grid_rows(right_zone, len(findings[:5]), gap_y=0.16 * sy)
        for idx, (fr, fnd) in enumerate(zip(f_rects, findings[:5]), start=1):
            sev = fnd.get("severity", "normal")
            bg = tokens["warning_bg"] if sev == "warning" else tokens["danger_bg"] if sev == "danger" else tokens["success_bg"] if sev == "success" else tokens["bg"]
            bd = tokens["warning_border"] if sev == "warning" else tokens["danger_border"] if sev == "danger" else tokens["success_border"] if sev == "success" else tokens["muted"]
            ink_t = tokens["warning_ink"] if sev == "warning" else tokens["danger_ink"] if sev == "danger" else tokens["success_ink"] if sev == "success" else tokens["accent_on_surface"]
            ftitle = format_value(fnd.get("title"), f"Observation {idx}")
            fdet = format_value(fnd.get("detail") or fnd.get("body"), "")
            pt = fit_font_size(f"{ftitle}\n{fdet}", fr.w, fr.h - 0.14 * sy, base_pt=scale_pt(14.5, sx, sy, 10.5), min_pt=9.5)
            card = _new_card(slide, tracker, fr, tokens, name=f"EDA Finding {idx}", fill_rgb=bg, border_rgb=bd, text=f"{ftitle}\n{fdet}", font_pt=pt)
            _add_card_paragraphs(
                card,
                [(ftitle, max(10.5, pt + 1.5), True, ink_t), (fdet, pt, False, tokens["ink"])],
                fonts["title"],
                fonts["body"],
                space_after_pt=3.0,
            )

    return {"layout": "exploratory_data_analysis", "findingCount": len(findings), "geometry": tracker.validate().to_dict()}


# 17. Model Comparison — Native Leaderboard Table (56%) + Native Horizontal Bar Chart (41%)
def build_model_comparison(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    has_bottom = is_present(data.get("bottomTakeaway"))
    area = get_content_rect(ctx, bottom_pad_in=1.85 if has_bottom else 0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    models = data.get("models") or []
    leaderboard = data.get("leaderboard")
    if not models and not leaderboard:
        raise ValueError("model_comparison requires 'models' or 'leaderboard'.")

    if leaderboard:
        headers = [str(h) for h in leaderboard["headers"]]
        rows = leaderboard["rows"]
        hl_idx = leaderboard.get("highlightRowIndex")
    else:
        metric_keys: list[str] = []
        for m in models:
            for k in (m.get("metrics") or {}).keys():
                if k not in metric_keys:
                    metric_keys.append(k)
        headers = ["Model", *metric_keys]
        rows = [[m.get("name"), *[(m.get("metrics") or {}).get(k) for k in metric_keys]] for m in models]
        hl_idx = next((i for i, m in enumerate(models) if m.get("highlight")), None)

    left_zone, right_zone = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.56, 0.44])
    add_native_table(
        slide,
        left_zone,
        headers,
        rows,
        tokens,
        fonts,
        name="Model Benchmark Leaderboard",
        highlight_row_index=hl_idx,
    )
    tracker.add(left_zone, check_overflow=False)

    # Derive native bar chart from primary metric column if numeric values exist
    primary_metric = format_value(data.get("primaryMetric"), "")
    col_idx = headers.index(primary_metric) if primary_metric in headers else (1 if len(headers) > 1 else -1)
    chart_cats: list[str] = []
    chart_vals: list[float] = []
    if col_idx >= 0:
        for r in rows:
            val = r[col_idx] if col_idx < len(r) else None
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                chart_cats.append(format_value(r[0], "Model"))
                chart_vals.append(float(val))

    if chart_cats:
        add_native_chart_frame(
            slide,
            right_zone,
            "bar",
            chart_cats,
            [{"name": headers[col_idx], "values": chart_vals}],
            tokens,
            fonts,
            chart_title=f"{headers[col_idx]} by Model",
        )
        tracker.add(right_zone, check_overflow=False)
    else:
        note_card = _new_card(
            slide,
            tracker,
            right_zone,
            tokens,
            name="Benchmark Comparison Notes",
            fill_rgb=tokens["bg"],
            border_rgb=tokens["muted"],
            text="No numeric primary metric selected for bar chart.",
            font_pt=13.0,
        )
        _add_card_paragraphs(
            note_card,
            [("CHART NOTE", scale_pt(14, sx, sy, 10), True, tokens["accent_on_surface"]), ("Supply numeric values in the primary metric column to render comparison bars.", 13.0, False, tokens["muted"])],
            fonts["title"],
            fonts["body"],
        )

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data.get("bottomTakeaway", ""), prefix="BENCHMARK SUMMARY:")

    return {"layout": "model_comparison", "modelCount": len(rows), "geometry": tracker.validate().to_dict()}


# 18. Feature Importance — Sorted Native Horizontal Bar Chart (61%) + Drivers Interpretation Panel (36%)
def build_feature_importance(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    has_bottom = is_present(data.get("bottomTakeaway"))
    area = get_content_rect(ctx, bottom_pad_in=1.85 if has_bottom else 0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    raw_features = data.get("features") or []
    if not raw_features:
        raise ValueError("feature_importance requires non-empty 'features'.")

    sorted_feats = sorted(
        raw_features,
        key=lambda f: float(f.get("importance")) if isinstance(f.get("importance"), (int, float)) else 0.0,
        reverse=True,
    )[:12]

    left_zone, right_zone = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.61, 0.39])
    cats = [format_value(f.get("name"), "Feature") for f in sorted_feats]
    vals = [float(f.get("importance", 0.0)) for f in sorted_feats]
    metric_lbl = format_value(data.get("metricLabel"), "Importance")

    add_native_chart_frame(
        slide,
        left_zone,
        "bar",
        cats,
        [{"name": metric_lbl, "values": vals}],
        tokens,
        fonts,
        chart_title=f"Feature Ranking ({metric_lbl})",
    )
    tracker.add(left_zone, check_overflow=False)

    interp = data.get("interpretations") or [
        {
            "title": f"#{i + 1} {format_value(f.get('name'))} ({format_value(f.get('importance'))})",
            "detail": format_value(f.get("note"), format_value(f.get("direction"), "")),
        }
        for i, f in enumerate(sorted_feats[:4])
    ]
    rows_r = grid_rows(right_zone, len(interp[:4]), gap_y=0.16 * sy)
    for idx, (rr, item) in enumerate(zip(rows_r, interp[:4]), start=1):
        ititle = format_value(item.get("title"), f"Driver {idx}")
        idet = format_value(item.get("detail"), "Measured feature contribution.")
        pt = fit_font_size(f"{ititle}\n{idet}", rr.w, rr.h - 0.12 * sy, base_pt=scale_pt(14.5, sx, sy, 10.5), min_pt=9.5)
        card = _new_card(
            slide,
            tracker,
            rr,
            tokens,
            name=f"Feature Driver {idx}",
            fill_rgb=tokens["bg"],
            border_rgb=tokens["accent"] if idx == 1 else tokens["muted"],
            text=f"{ititle}\n{idet}",
            font_pt=pt,
        )
        _add_card_paragraphs(
            card,
            [(ititle, max(10.5, pt + 1.5), True, tokens["accent_on_surface"]), (idet, pt, False, tokens["ink"])],
            fonts["title"],
            fonts["body"],
            space_after_pt=2.5,
        )

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data.get("bottomTakeaway", ""), prefix="FEATURE INSIGHT:")

    return {"layout": "feature_importance", "featureCount": len(sorted_feats), "geometry": tracker.validate().to_dict()}


# 19. Results and Discussion — Core Result + Evidence Table (54%) + Discussion Matrix (43%)
def build_results_and_discussion(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.42)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    headline = data.get("headlineResult") or {}
    results_table = data.get("resultsTable")
    disc_points = data.get("discussionPoints") or []
    if not headline and not results_table and not disc_points:
        raise ValueError("results_and_discussion requires 'headlineResult', 'resultsTable', or 'discussionPoints'.")

    left_col, right_col = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.53, 0.47])

    if headline and results_table:
        hl_box, tbl_box = grid_rows(left_col, 2, gap_y=0.22 * sy, ratios=[0.32, 0.68])
    elif headline:
        hl_box, tbl_box = left_col, None
    else:
        hl_box, tbl_box = None, left_col

    if hl_box is not None:
        m_lbl = format_value(headline.get("metricLabel"), "PRIMARY RESULT")
        m_val = format_value(headline.get("value"), "")
        m_sum = format_value(headline.get("summary"), "")
        full = "\n".join(x for x in [m_lbl, m_val, m_sum] if x)
        s_pt = fit_font_size(full, hl_box.w, hl_box.h - 0.25 * sy, base_pt=scale_pt(16, sx, sy, 11), min_pt=10.5)
        hc = _new_card(
            slide,
            tracker,
            hl_box,
            tokens,
            name="Headline Experimental Result",
            fill_rgb=tokens["success_bg"],
            border_rgb=tokens["success_border"],
            text=full,
            font_pt=s_pt,
        )
        paras: list[tuple[str, float, bool, RGBColor]] = [(m_lbl, scale_pt(13, sx, sy, 10), True, tokens["success_ink"])]
        if m_val != "":
            paras.append((m_val, scale_pt(30, sx, sy, 16), True, tokens["ink"]))
        if m_sum:
            paras.append((m_sum, s_pt, False, tokens["ink"]))
        _add_card_paragraphs(hc, paras, fonts["title"], fonts["body"], space_after_pt=4.0)

    if tbl_box is not None and results_table:
        add_native_table(
            slide,
            tbl_box,
            [str(h) for h in results_table["headers"]],
            results_table["rows"],
            tokens,
            fonts,
            name="Quantitative Results Table",
        )
        tracker.add(tbl_box, check_overflow=False)

    if disc_points:
        d_rects = grid_rows(right_col, len(disc_points[:4]), gap_y=0.18 * sy)
        for idx, (dr, dp) in enumerate(zip(d_rects, disc_points[:4]), start=1):
            heading = format_value(dp.get("heading") or dp.get("title"), f"Discussion {idx}")
            body = format_value(dp.get("body") or dp.get("detail"), "")
            pt = fit_font_size(f"{heading}\n{body}", dr.w, dr.h - 0.14 * sy, base_pt=scale_pt(15, sx, sy, 10.5), min_pt=9.5)
            card = _new_card(
                slide,
                tracker,
                dr,
                tokens,
                name=f"Discussion Point {idx}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["muted"],
                text=f"{heading}\n{body}",
                font_pt=pt,
            )
            _add_card_paragraphs(
                card,
                [(heading, max(10.5, pt + 1.5), True, tokens["accent_on_surface"]), (body, pt, False, tokens["ink"])],
                fonts["title"],
                fonts["body"],
            )

    return {"layout": "results_and_discussion", "discussionCount": len(disc_points), "geometry": tracker.validate().to_dict()}


# 20. Conclusion — Synthesis Header + Contribution Pillars + Implications / Future Work Footer
def build_conclusion(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    summary = format_value(data.get("summary"), "")
    contributions = data.get("contributions") or []
    implications = format_value(data.get("implications"), "")
    future_work = format_value(data.get("futureWork"), "")
    if not summary and not contributions:
        raise ValueError("conclusion requires 'summary' or 'contributions'.")

    has_footer = bool(implications or future_work)
    ratios = [0.22, 0.56, 0.22] if (summary and has_footer) else ([0.26, 0.74] if summary else [0.74, 0.26])
    bands = grid_rows(area, len(ratios), gap_y=0.22 * sy, ratios=ratios)

    b_idx = 0
    if summary:
        s_pt = fit_font_size(summary, bands[b_idx].w, bands[b_idx].h - 0.18 * sy, base_pt=scale_pt(19, sx, sy, 12), min_pt=11.0)
        sc = _new_card(
            slide,
            tracker,
            bands[b_idx],
            tokens,
            name="Conclusion Synthesis",
            fill_rgb=tokens["accent"],
            rounded=True,
            text=summary,
            font_pt=s_pt,
        )
        _add_card_paragraphs(
            sc,
            [(summary, s_pt, True, tokens["accent_ink"])],
            fonts["title"],
            fonts["body"],
            align=PP_ALIGN.CENTER,
            anchor=MSO_ANCHOR.MIDDLE,
        )
        b_idx += 1

    if contributions:
        p_band = bands[b_idx]
        cols = grid_columns(p_band, len(contributions[:4]), gap_x=0.28 * sx)
        for idx, (cr, item) in enumerate(zip(cols, contributions[:4]), start=1):
            ctitle = format_value(item.get("title"), f"Contribution {idx}")
            cdet = format_value(item.get("detail") or item.get("desc"), "")
            pt = fit_font_size(f"0{idx}\n{ctitle}\n{cdet}", cr.w, cr.h - 0.22 * sy, base_pt=scale_pt(15.5, sx, sy, 10.5), min_pt=10.0)
            card = _new_card(slide, tracker, cr, tokens, name=f"Contribution Pillar {idx}", fill_rgb=tokens["bg"], border_rgb=tokens["muted"], text=f"{ctitle}\n{cdet}", font_pt=pt)
            _add_card_paragraphs(
                card,
                [(f"0{idx}", scale_pt(24, sx, sy, 14), True, tokens["secondary"]), (ctitle, max(11.0, pt + 1.5), True, tokens["accent_on_surface"]), (cdet, pt, False, tokens["ink"])],
                fonts["title"],
                fonts["body"],
                space_after_pt=6.0,
            )
        b_idx += 1

    if has_footer and b_idx < len(bands):
        f_band = bands[b_idx]
        if implications and future_work:
            f_left, f_right = grid_columns(f_band, 2, gap_x=0.30 * sx)
            pairs = [(f_left, "PRACTICAL IMPLICATIONS", implications), (f_right, "LIMITATIONS & FUTURE WORK", future_work)]
        elif implications:
            pairs = [(f_band, "PRACTICAL IMPLICATIONS", implications)]
        else:
            pairs = [(f_band, "LIMITATIONS & FUTURE WORK", future_work)]

        for box_r, hdr, body in pairs:
            pt = fit_font_size(body, box_r.w, box_r.h - 0.35 * sy, base_pt=scale_pt(14.5, sx, sy, 10), min_pt=9.5)
            fc = _new_card(slide, tracker, box_r, tokens, name=hdr, fill_rgb=tokens["surface"], border_rgb=tokens["muted"], text=body, font_pt=pt)
            _add_card_paragraphs(fc, [(hdr, scale_pt(12.5, sx, sy, 9.5), True, tokens["accent_on_surface"]), (body, pt, False, tokens["ink"])], fonts["title"], fonts["body"], space_after_pt=3.0)

    return {"layout": "conclusion", "contributionCount": len(contributions), "geometry": tracker.validate().to_dict()}


# 21. References — Academic Hanging Bibliography Index
def build_references(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    raw_refs = data.get("references") or []
    if not raw_refs:
        raise ValueError("references layout requires non-empty 'references'.")

    norm_refs: list[tuple[str, str]] = []
    for idx, r in enumerate(raw_refs[:16], start=1):
        if isinstance(r, dict):
            rid = format_value(r.get("id"), str(idx))
            cit = format_value(r.get("citation"), "")
            year = format_value(r.get("year"), "")
            doi = format_value(r.get("doi"), "")
            full = cit
            if year and f"({year})" not in cit:
                full = f"{full} ({year})"
            if doi:
                full = f"{full}  DOI/URL: {doi}"
            norm_refs.append((f"[{rid}]", full.strip()))
        else:
            norm_refs.append((f"[{idx}]", format_value(r, "")))

    use_two_cols = len(norm_refs) > 6
    if use_two_cols:
        half = (len(norm_refs) + 1) // 2
        cols = grid_columns(area, 2, gap_x=0.35 * sx)
        groups = [(cols[0], norm_refs[:half]), (cols[1], norm_refs[half:])]
    else:
        groups = [(area, norm_refs)]

    for col_box, chunk in groups:
        rows = grid_rows(col_box, len(chunk), gap_y=0.12 * sy)
        for row_r, (badge_txt, cit_txt) in zip(rows, chunk):
            pt = fit_font_size(f"{badge_txt} {cit_txt}", row_r.w, row_r.h, base_pt=scale_pt(13.5, sx, sy, 10), min_pt=9.5, padding_y_in=0.06)
            card = _new_card(
                slide,
                tracker,
                row_r,
                tokens,
                name=f"Reference {badge_txt}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["muted"],
                rounded=False,
                line_pt=0.75,
                text=f"{badge_txt} {cit_txt}",
                font_pt=pt,
            )
            tf = card.text_frame
            tf.word_wrap = True
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            r_id = p.add_run()
            r_id.text = badge_txt + " "
            r_id.font.name = fonts["title"]
            r_id.font.size = Pt(pt)
            r_id.font.bold = True
            r_id.font.color.rgb = tokens["accent_on_surface"]
            r_body = p.add_run()
            r_body.text = cit_txt
            r_body.font.name = fonts["body"]
            r_body.font.size = Pt(pt)
            r_body.font.color.rgb = tokens["ink"]

    return {"layout": "references", "referenceCount": len(norm_refs), "geometry": tracker.validate().to_dict()}


# 22. Image and Caption — Framed Media (62%) + Analytical Caption Rail (35%)
def build_image_and_caption(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    area = get_content_rect(ctx, bottom_pad_in=0.45)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    img_path = data.get("imagePath") or data.get("image_path")
    fig_label = format_value(data.get("figureLabel"), "FIGURE")
    caption = format_value(data.get("caption"), "")
    source = format_value(data.get("source"), "")
    pos = str(data.get("imagePosition") or "left").lower()

    if pos == "right":
        cap_rect, media_rect = grid_columns(area, 2, gap_x=0.38 * sx, ratios=[0.37, 0.63])
    else:
        media_rect, cap_rect = grid_columns(area, 2, gap_x=0.38 * sx, ratios=[0.63, 0.37])

    add_fitted_picture(slide, media_rect, img_path, tokens, fonts, name="Figure Media Frame")
    tracker.add(media_rect, check_overflow=False)

    cap_pt = fit_font_size(caption + ("\n" + source if source else ""), cap_rect.w, cap_rect.h - 0.65 * sy, base_pt=scale_pt(16, sx, sy, 11), min_pt=10.0)
    card = _new_card(
        slide,
        tracker,
        cap_rect,
        tokens,
        name="Figure Caption Panel",
        fill_rgb=tokens["bg"],
        border_rgb=tokens["accent"],
        text=caption,
        font_pt=cap_pt,
    )
    paras: list[tuple[str, float, bool, RGBColor]] = [(fig_label.upper(), scale_pt(13, sx, sy, 10), True, tokens["accent_on_surface"])]
    if caption:
        paras.append((caption, cap_pt, False, tokens["ink"]))
    if source:
        paras.append((f"Source: {source}", max(9.5, cap_pt - 2.0), False, tokens["muted"]))
    _add_card_paragraphs(card, paras, fonts["title"], fonts["body"], space_after_pt=8.0)

    return {"layout": "image_and_caption", "imagePosition": pos, "geometry": tracker.validate().to_dict()}


# 23. Full-Width Image — Aspect-Preserved Canvas Media + Footer Strip
def build_full_width_image(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens, include_header=False)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    w_in, h_in = ctx["w_in"], ctx["h_in"]
    tracker = LayoutRectTracker(w_in, h_in)

    img_path = data.get("imagePath") or data.get("image_path")
    title = format_value(data.get("title"), "")
    caption = format_value(data.get("caption"), "")
    source = format_value(data.get("source"), "")

    pad_x = 0.60 * sx
    pad_top = 0.45 * sy
    footer_h = 1.35 * sy
    pad_bottom = 0.42 * sy
    media_rect = Rect(pad_x, pad_top, w_in - 2.0 * pad_x, h_in - pad_top - footer_h - pad_bottom - 0.20 * sy, label="full_media")
    add_fitted_picture(slide, media_rect, img_path, tokens, fonts, name="Full Width Figure")
    tracker.add(media_rect, check_overflow=False)

    footer_rect = Rect(pad_x, h_in - footer_h - pad_bottom, media_rect.w, footer_h, label="full_media_footer")
    footer_txt = "  |  ".join(x for x in [title, caption, f"Source: {source}" if source else ""] if x)
    f_pt = fit_font_size(footer_txt or "Figure", footer_rect.w, footer_rect.h - 0.16 * sy, base_pt=scale_pt(16, sx, sy, 11), min_pt=10.0)
    footer = _new_card(
        slide,
        tracker,
        footer_rect,
        tokens,
        name="Full Image Caption Bar",
        fill_rgb=tokens["bg"],
        border_rgb=tokens["accent"],
        rounded=False,
        text=footer_txt,
        font_pt=f_pt,
    )
    _add_card_paragraphs(
        footer,
        [(title, scale_pt(18, sx, sy, 12), True, tokens["accent_on_surface"]), (caption + (f" ({source})" if source else ""), f_pt, False, tokens["ink"])],
        fonts["title"],
        fonts["body"],
        space_after_pt=3.0,
        anchor=MSO_ANCHOR.MIDDLE,
    )

    return {"layout": "full_width_image", "geometry": tracker.validate().to_dict()}


# 24. Quote — High-Whitespace Editorial Typography
def build_quote(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens, include_header=False)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    w_in, h_in = ctx["w_in"], ctx["h_in"]
    tracker = LayoutRectTracker(w_in, h_in)

    quote_txt = format_value(data.get("quote") or data.get("title"), "")
    if not quote_txt:
        raise ValueError("quote layout requires non-empty 'quote'.")
    author = format_value(data.get("author"), "")
    affiliation = format_value(data.get("affiliation") or data.get("source"), "")

    mark_rect = Rect(1.8 * sx, 0.85 * sy, 1.8 * sx, 1.65 * sy, label="quote_mark")
    mark_box = slide.shapes.add_textbox(Inches(mark_rect.x), Inches(mark_rect.y), Inches(mark_rect.w), Inches(mark_rect.h))
    mark_box.name = "Quotation Mark Motif"
    tracker.add(mark_rect, check_overflow=False)
    _add_card_paragraphs(mark_box, [("“", scale_pt(88, sx, sy, 44), True, tokens["accent"])], fonts["title"], fonts["body"])

    body_rect = Rect(2.0 * sx, 2.6 * sy, w_in - 4.0 * sx, 4.5 * sy, label="quote_body")
    q_pt = fit_font_size(quote_txt, body_rect.w, body_rect.h, base_pt=scale_pt(32, sx, sy, 16), min_pt=14.0)
    q_box = slide.shapes.add_textbox(Inches(body_rect.x), Inches(body_rect.y), Inches(body_rect.w), Inches(body_rect.h))
    q_box.name = "Quote Statement"
    tracker.add(body_rect, text=quote_txt, font_pt=q_pt)
    _add_card_paragraphs(q_box, [(quote_txt, q_pt, True, tokens["ink"])], fonts["title"], fonts["body"], anchor=MSO_ANCHOR.MIDDLE)

    rule_rect = Rect(2.0 * sx, body_rect.bottom + 0.30 * sy, 3.2 * sx, 0.06 * sy, label="quote_rule")
    _new_card(slide, tracker, rule_rect, tokens, name="Quote Attribution Rule", fill_rgb=tokens["accent"], rounded=False, check_overflow=False)

    if author or affiliation:
        attr_rect = Rect(2.0 * sx, rule_rect.bottom + 0.25 * sy, body_rect.w, 1.4 * sy, label="quote_attribution")
        attr_box = slide.shapes.add_textbox(Inches(attr_rect.x), Inches(attr_rect.y), Inches(attr_rect.w), Inches(attr_rect.h))
        attr_box.name = "Quote Attribution"
        tracker.add(attr_rect, text=f"{author} {affiliation}", font_pt=scale_pt(18, sx, sy, 12))
        _add_card_paragraphs(
            attr_box,
            [(f"— {author}" if author else "", scale_pt(20, sx, sy, 12), True, tokens["accent_on_surface"]), (affiliation, scale_pt(15, sx, sy, 10.5), False, tokens["muted"])],
            fonts["title"],
            fonts["body"],
            space_after_pt=2.0,
        )

    return {"layout": "quote", "geometry": tracker.validate().to_dict()}


# 25. Technical Architecture — Multi-Tier Layered Diagram + Orthogonal Native Connectors + Spec Rail
def build_technical_architecture(slide, prs, data: dict[str, Any]) -> dict[str, Any]:
    tokens = resolve_palette_tokens(data.get("palette"))
    ctx = setup_slide_canvas(slide, prs, data, tokens)
    sx, sy = ctx["sx"], ctx["sy"]
    fonts = ctx["fonts"]
    has_bottom = is_present(data.get("bottomTakeaway"))
    area = get_content_rect(ctx, bottom_pad_in=1.85 if has_bottom else 0.42)
    tracker = LayoutRectTracker(ctx["w_in"], ctx["h_in"])

    layers = data.get("layers") or []
    specs = data.get("specs") or []
    if not layers:
        raise ValueError("technical_architecture requires non-empty 'layers'.")

    if specs:
        diag_zone, spec_zone = grid_columns(area, 2, gap_x=0.35 * sx, ratios=[0.70, 0.30])
    else:
        diag_zone, spec_zone = area, None

    tier_bands = grid_rows(diag_zone, len(layers[:4]), gap_y=0.34 * sy)
    layer_anchors: list[tuple[float, float, float]] = []  # (center_x, top_y, bottom_y)

    for idx, (trect, layer) in enumerate(zip(tier_bands, layers[:4]), start=1):
        lname = format_value(layer.get("name"), f"Tier {idx}")
        nodes = [format_value(n, "") for n in (layer.get("nodes") or []) if is_present(n)] or [lname]
        tier_bg = _new_card(
            slide,
            tracker,
            trect,
            tokens,
            name=f"Architecture Layer {idx}: {lname}",
            fill_rgb=tokens["bg"],
            border_rgb=tokens["accent"] if idx == 1 else tokens["muted"],
            rounded=True,
            check_overflow=False,
        )
        # Keep container card excluded from sibling collision against inner nodes
        tracker.boxes[-1].allow_overlap = True

        # Layer title label strip along left edge
        lbl_w = min(2.35 * sx, trect.w * 0.24)
        lbl_r = Rect(trect.x + 0.14 * sx, trect.y + 0.14 * sy, lbl_w, max(0.35, trect.h - 0.28 * sy), label=f"tier_lbl_{idx}")
        l_pt = fit_font_size(lname, lbl_r.w, lbl_r.h, base_pt=scale_pt(14.5, sx, sy, 10.5), min_pt=9.5)
        lbox = _new_card(
            slide,
            tracker,
            lbl_r,
            tokens,
            name=f"Tier Label {idx}",
            fill_rgb=tokens["accent"] if idx % 2 == 1 else tokens["secondary"],
            rounded=True,
            text=lname,
            font_pt=l_pt,
        )
        _add_card_paragraphs(
            lbox,
            [(lname, l_pt, True, tokens["accent_ink"])],
            fonts["title"],
            fonts["body"],
            align=PP_ALIGN.CENTER,
            space_after_pt=0,
            anchor=MSO_ANCHOR.MIDDLE,
        )

        nodes_area = Rect(
            lbl_r.right + 0.22 * sx,
            trect.y + 0.16 * sy,
            max(1.0, trect.right - lbl_r.right - 0.36 * sx),
            max(0.35, trect.h - 0.32 * sy),
            label=f"tier_nodes_{idx}",
        )
        node_rects = grid_columns(nodes_area, len(nodes[:5]), gap_x=0.18 * sx)
        for nidx, (nrect, nlabel) in enumerate(zip(node_rects, nodes[:5]), start=1):
            n_pt = fit_font_size(nlabel, nrect.w, nrect.h, base_pt=scale_pt(14.0, sx, sy, 10), min_pt=9.5)
            ncard = _new_card(
                slide,
                tracker,
                nrect,
                tokens,
                name=f"Tier {idx} Node {nidx}",
                fill_rgb=tokens["surface"],
                border_rgb=tokens["secondary"],
                rounded=True,
                text=nlabel,
                font_pt=n_pt,
            )
            _add_card_paragraphs(
                ncard,
                [(nlabel, n_pt, True, tokens["ink"])],
                fonts["title"],
                fonts["body"],
                align=PP_ALIGN.CENTER,
                space_after_pt=0,
                anchor=MSO_ANCHOR.MIDDLE,
            )

        layer_anchors.append((nodes_area.center_x, trect.y, trect.bottom))

    # Connect consecutive tiers using real native PowerPoint straight connectors
    for i in range(len(layer_anchors) - 1):
        cx1, _, bot1 = layer_anchors[i]
        cx2, top2, _ = layer_anchors[i + 1]
        add_line_connector(
            slide,
            cx1,
            bot1,
            cx2,
            top2,
            tokens["accent"],
            width_pt=2.5,
            name=f"Layer Connector {i + 1}-{i + 2}",
        )

    if spec_zone is not None and specs:
        s_rows = grid_rows(spec_zone, len(specs[:5]), gap_y=0.14 * sy)
        for sidx, (sr, sp) in enumerate(zip(s_rows, specs[:5]), start=1):
            slbl = format_value(sp.get("label"), f"Spec {sidx}")
            sval = format_value(sp.get("value"), "N/A")
            pt = fit_font_size(f"{slbl}\n{sval}", sr.w, sr.h - 0.10 * sy, base_pt=scale_pt(14, sx, sy, 10), min_pt=9.5)
            sc = _new_card(
                slide,
                tracker,
                sr,
                tokens,
                name=f"System Spec {sidx}",
                fill_rgb=tokens["bg"],
                border_rgb=tokens["muted"],
                text=f"{slbl}\n{sval}",
                font_pt=pt,
            )
            _add_card_paragraphs(
                sc,
                [(slbl.upper(), max(9.5, pt - 1.0), True, tokens["accent_on_surface"]), (sval, pt, False, tokens["ink"])],
                fonts["title"],
                fonts["body"],
                space_after_pt=2.0,
            )

    if has_bottom:
        add_bottom_banner(slide, ctx, tokens, data.get("bottomTakeaway", ""), prefix="ARCHITECTURE:")

    return {"layout": "technical_architecture", "layerCount": len(layers[:4]), "geometry": tracker.validate().to_dict()}


EXTENDED_LAYOUT_BUILDERS = {
    "table_of_contents": build_table_of_contents,
    "section_divider": build_section_divider,
    "problem_statement": build_problem_statement,
    "research_methodology": build_research_methodology,
    "dataset_overview": build_dataset_overview,
    "exploratory_data_analysis": build_eda_summary,
    "eda_summary": build_eda_summary,
    "model_comparison": build_model_comparison,
    "feature_importance": build_feature_importance,
    "results_and_discussion": build_results_and_discussion,
    "results_discussion": build_results_and_discussion,
    "conclusion": build_conclusion,
    "references": build_references,
    "image_and_caption": build_image_and_caption,
    "image_caption": build_image_and_caption,
    "full_width_image": build_full_width_image,
    "quote": build_quote,
    "technical_architecture": build_technical_architecture,
}
