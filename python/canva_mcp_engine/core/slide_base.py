"""Shared slide canvas setup, value formatting, and shape management utilities."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

from .geometry import Rect, fit_font_size
from .typography import get_typography_fonts


def format_value(value: Any, missing_placeholder: str = "N/A") -> str:
    """Format scalar values faithfully while preserving 0, 0.0, False, and negative numbers."""
    if value is None:
        return missing_placeholder
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    text = str(value).strip()
    return text if text != "" else missing_placeholder


def is_present(value: Any) -> bool:
    """Return True if value is non-null and non-empty (0 and False count as present)."""
    if value is None:
        return False
    if isinstance(value, str) and value.strip() == "":
        return False
    return True


def clear_slide_shapes(slide) -> None:
    """Remove all shapes on a single slide when rebuilding its full layout."""
    sp_tree = slide.shapes._spTree
    for el in list(sp_tree):
        if el.tag.endswith("nvGrpSpPr") or el.tag.endswith("grpSpPr"):
            continue
        sp_tree.remove(el)


def slide_scale(prs) -> tuple[float, float, float, float]:
    """Return (width_in, height_in, sx, sy) relative to the 20x11.25 reference grid."""
    w_in = prs.slide_width.inches
    h_in = prs.slide_height.inches
    return w_in, h_in, w_in / 20.0, h_in / 11.25


def scale_pt(base_pt: float, sx: float, sy: float, min_pt: float = 10.0) -> float:
    """Scale font size proportionally to canvas dimensions without unreadable shrinkage."""
    factor = min(sx, sy)
    return max(min_pt, round(base_pt * factor, 1))


def setup_slide_canvas(
    slide,
    prs,
    data: dict[str, Any],
    tokens: dict[str, Any],
    *,
    include_header: bool = True,
    clear_existing: bool = True,
) -> dict[str, Any]:
    """Initialize slide background, accent bar, title, optional presenter badge, and context box."""
    if clear_existing:
        clear_slide_shapes(slide)

    w_in, h_in, sx, sy = slide_scale(prs)
    fonts = get_typography_fonts(data.get("typography"))

    bg_shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(w_in), Inches(h_in)
    )
    bg_shape.name = "Native Canvas Background"
    bg_shape.fill.solid()
    bg_shape.fill.fore_color.rgb = tokens["surface"]
    bg_shape.line.fill.background()

    if not include_header:
        return {
            "w_in": w_in,
            "h_in": h_in,
            "sx": sx,
            "sy": sy,
            "fonts": fonts,
            "content_top_in": 0.8 * sy,
        }

    margin_x = 1.0 * sx
    usable_w = w_in - 2.0 * margin_x

    top_bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(margin_x),
        Inches(0.35 * sy),
        Inches(usable_w),
        Inches(0.06 * sy),
    )
    top_bar.name = "Top Accent Bar"
    top_bar.fill.solid()
    top_bar.fill.fore_color.rgb = tokens["accent"]
    top_bar.line.fill.background()

    presenter = str(data.get("presenter") or "").strip()
    title_w = (12.80 * sx) if presenter else usable_w

    title_text = format_value(data.get("title"), missing_placeholder="")
    if title_text:
        title_box = slide.shapes.add_textbox(
            Inches(margin_x),
            Inches(0.45 * sy),
            Inches(title_w),
            Inches(1.10 * sy),
        )
        title_box.name = "Slide Title"
        tf = title_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title_text
        p.font.name = fonts["title"]
        p.font.size = Pt(scale_pt(34, sx, sy, 18))
        p.font.bold = True
        p.font.color.rgb = tokens["accent_on_surface"]

    # Presenter badge is rendered ONLY when explicitly provided (never hardcoded).
    if presenter:
        pres_w = 5.0 * sx
        pres_box = slide.shapes.add_textbox(
            Inches(w_in - margin_x - pres_w),
            Inches(0.50 * sy),
            Inches(pres_w),
            Inches(0.85 * sy),
        )
        pres_box.name = "Presenter Badge"
        tf_p = pres_box.text_frame
        tf_p.word_wrap = True
        p_p = tf_p.paragraphs[0]
        p_p.text = presenter
        p_p.alignment = PP_ALIGN.RIGHT
        p_p.font.name = fonts["body"]
        p_p.font.size = Pt(scale_pt(28, sx, sy, 14))
        p_p.font.bold = True
        p_p.font.color.rgb = tokens["secondary"]

    subtitle_ctx = format_value(data.get("subtitleContext"), missing_placeholder="")
    if subtitle_ctx:
        tb_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            Inches(margin_x),
            Inches(1.70 * sy),
            Inches(usable_w),
            Inches(0.75 * sy),
        )
        tb_box.name = "Top Context Box"
        tb_box.fill.solid()
        tb_box.fill.fore_color.rgb = tokens["bg"]
        tb_box.line.color.rgb = tokens["muted"]
        tb_box.line.width = Pt(1.25)
        tf_tb = tb_box.text_frame
        tf_tb.word_wrap = True
        p = tf_tb.paragraphs[0]
        p.text = subtitle_ctx
        p.font.name = fonts["body"]
        p.font.size = Pt(scale_pt(22, sx, sy, 12))
        p.font.bold = False
        p.font.color.rgb = tokens["ink"]
        content_top_in = 2.65 * sy
    else:
        content_top_in = 1.75 * sy

    return {
        "w_in": w_in,
        "h_in": h_in,
        "sx": sx,
        "sy": sy,
        "margin_x": margin_x,
        "usable_w": usable_w,
        "fonts": fonts,
        "content_top_in": content_top_in,
    }


def add_bottom_banner(
    slide,
    layout_ctx: dict[str, Any],
    tokens: dict[str, Any],
    text: str,
    prefix: str = "",
    y_in: float | None = None,
    h_in: float | None = None,
) -> None:
    """Render a consistent bottom takeaway banner when content is explicitly provided."""
    clean_text = format_value(text, missing_placeholder="")
    if not clean_text:
        return
    sx = layout_ctx["sx"]
    sy = layout_ctx["sy"]
    margin_x = layout_ctx["margin_x"]
    usable_w = layout_ctx["usable_w"]
    banner_h = h_in if h_in is not None else 1.15 * sy
    banner_y = y_in if y_in is not None else (layout_ctx["h_in"] - banner_h - 0.45 * sy)
    fonts = layout_ctx["fonts"]

    banner = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(margin_x),
        Inches(banner_y),
        Inches(usable_w),
        Inches(banner_h),
    )
    banner.name = "Bottom Banner"
    banner.fill.solid()
    banner.fill.fore_color.rgb = tokens["bg"]
    banner.line.color.rgb = tokens["muted"]
    banner.line.width = Pt(1.5)
    tf_b = banner.text_frame
    tf_b.word_wrap = True
    p = tf_b.paragraphs[0]
    if prefix:
        r1 = p.add_run()
        r1.text = prefix.rstrip() + " "
        r1.font.name = fonts["title"]
        r1.font.size = Pt(scale_pt(23, sx, sy, 12))
        r1.font.bold = True
        r1.font.color.rgb = tokens["accent_on_surface"]
    r2 = p.add_run()
    r2.text = clean_text
    r2.font.name = fonts["body"]
    r2.font.size = Pt(scale_pt(22, sx, sy, 12))
    r2.font.color.rgb = tokens["ink"]


def get_content_rect(ctx: dict[str, Any], bottom_pad_in: float = 0.50) -> Rect:
    """Return usable interior bounding rectangle below the header/context box."""
    sy = ctx["sy"]
    margin_x = ctx.get("margin_x", 1.0 * ctx["sx"])
    usable_w = ctx.get("usable_w", ctx["w_in"] - 2.0 * margin_x)
    top = ctx.get("content_top_in", 1.75 * sy)
    bottom = ctx["h_in"] - bottom_pad_in * sy
    return Rect(x=margin_x, y=top, w=usable_w, h=max(1.2, bottom - top), label="content_area")


def add_native_table(
    slide,
    rect: Rect,
    headers: list[str],
    rows: list[list[Any]],
    tokens: dict[str, Any],
    fonts: dict[str, str],
    *,
    name: str = "Native Data Table",
    highlight_row_index: int | None = None,
    max_font_pt: float = 13.0,
    min_font_pt: float = 9.0,
):
    """Create a styled native editable PowerPoint table fitting inside rect."""
    col_count = max(1, len(headers))
    display_rows = rows[:14]  # Prevent impossible row packing; caller paginates larger sets
    total_rows = 1 + len(display_rows)
    shape = slide.shapes.add_table(
        total_rows,
        col_count,
        Inches(rect.x),
        Inches(rect.y),
        Inches(rect.w),
        Inches(rect.h),
    )
    shape.name = name
    table = shape.table
    col_w_in = rect.w / col_count
    row_h_in = rect.h / total_rows

    longest_cell = max(
        [len(str(h)) for h in headers] + [len(format_value(c)) for r in display_rows for c in r] + [4]
    )
    est_sample = "x" * longest_cell
    body_pt = fit_font_size(
        est_sample,
        max(0.5, col_w_in - 0.12),
        max(0.22, row_h_in - 0.06),
        base_pt=max_font_pt,
        min_pt=min_font_pt,
        padding_x_in=0.08,
        padding_y_in=0.05,
    )
    header_pt = min(max_font_pt + 1.0, body_pt + 1.0)

    for c_idx, h_text in enumerate(headers):
        cell = table.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = tokens["accent"]
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = format_value(h_text, "")
        p.font.name = fonts["title"]
        p.font.size = Pt(header_pt)
        p.font.bold = True
        p.font.color.rgb = tokens["accent_ink"]

    for r_idx, row_vals in enumerate(display_rows, start=1):
        is_hl = highlight_row_index is not None and (r_idx - 1) == highlight_row_index
        bg_col = tokens["success_bg"] if is_hl else (tokens["surface"] if r_idx % 2 == 1 else tokens["bg"])
        fg_col = tokens["success_ink"] if is_hl else tokens["ink"]
        for c_idx in range(col_count):
            val = row_vals[c_idx] if c_idx < len(row_vals) else None
            cell = table.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg_col
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = format_value(val, "N/A")
            p.font.name = fonts["body"]
            p.font.size = Pt(body_pt)
            p.font.bold = is_hl or (c_idx == 0)
            p.font.color.rgb = fg_col

    return shape


def add_native_chart_frame(
    slide,
    rect: Rect,
    chart_type: str,
    categories: list[str],
    series_list: list[dict[str, Any]],
    tokens: dict[str, Any],
    fonts: dict[str, str],
    *,
    chart_title: str = "",
    palette_rgb_list: list[Any] | None = None,
):
    """Add an editable native python-pptx vector chart inside rect."""
    chart_data = CategoryChartData()
    chart_data.categories = [format_value(c, "") for c in categories]
    for s in series_list:
        raw_vals = s.get("values") or []
        clean_vals = [float(v) if (v is not None and not isinstance(v, bool) and str(v).strip() != "") else None for v in raw_vals]
        chart_data.add_series(format_value(s.get("name"), "Series"), clean_vals)

    type_map = {
        "line": XL_CHART_TYPE.LINE_MARKERS,
        "column": XL_CHART_TYPE.COLUMN_CLUSTERED,
        "bar": XL_CHART_TYPE.BAR_CLUSTERED,
        "area": XL_CHART_TYPE.AREA,
        "pie": XL_CHART_TYPE.PIE,
    }
    xl_type = type_map.get(str(chart_type).lower(), XL_CHART_TYPE.COLUMN_CLUSTERED)
    chart_shape = slide.shapes.add_chart(
        xl_type,
        Inches(rect.x),
        Inches(rect.y),
        Inches(rect.w),
        Inches(rect.h),
        chart_data,
    )
    chart = chart_shape.chart
    chart.has_legend = len(series_list) > 1 or xl_type == XL_CHART_TYPE.PIE
    if chart.has_legend:
        chart.legend.position = XL_LEGEND_POSITION.BOTTOM
        chart.legend.font.size = Pt(11)
        chart.legend.font.name = fonts["body"]

    if chart_title:
        chart.has_title = True
        chart.chart_title.text_frame.text = chart_title
        for p in chart.chart_title.text_frame.paragraphs:
            p.font.name = fonts["title"]
            p.font.size = Pt(15)
            p.font.bold = True
            p.font.color.rgb = tokens["ink"]
    else:
        chart.has_title = False

    colors = palette_rgb_list or [tokens["accent"], tokens["secondary"], tokens["success_border"], tokens["warning_border"]]
    plot = chart.plots[0]
    for idx, s in enumerate(plot.series):
        col = colors[idx % len(colors)]
        if xl_type == XL_CHART_TYPE.LINE_MARKERS:
            s.format.line.color.rgb = col
            s.format.line.width = Pt(2.75)
        elif xl_type != XL_CHART_TYPE.PIE:
            s.format.fill.solid()
            s.format.fill.fore_color.rgb = col

    if xl_type != XL_CHART_TYPE.PIE:
        try:
            chart.category_axis.tick_labels.font.size = Pt(11)
            chart.category_axis.tick_labels.font.name = fonts["body"]
            chart.category_axis.tick_labels.font.color.rgb = tokens["ink"]
            chart.value_axis.tick_labels.font.size = Pt(11)
            chart.value_axis.tick_labels.font.name = fonts["body"]
            chart.value_axis.tick_labels.font.color.rgb = tokens["muted"]
        except Exception:
            pass

    return chart_shape


def add_fitted_picture(
    slide,
    rect: Rect,
    image_path: str | None,
    tokens: dict[str, Any],
    fonts: dict[str, str],
    *,
    name: str = "Slide Media",
    empty_message: str = "No valid image path supplied.",
):
    """Render an aspect-ratio-preserving image inside rect, or an explicit diagnostic frame if absent."""
    p = Path(str(image_path)) if is_present(image_path) else None
    if p is not None and p.is_file():
        try:
            from PIL import Image

            with Image.open(p) as im:
                img_w, img_h = im.size
            ratio_img = img_w / max(1, img_h)
            ratio_box = rect.w / max(0.01, rect.h)
            if ratio_img >= ratio_box:
                fit_w = rect.w
                fit_h = fit_w / ratio_img
                left = rect.x
                top = rect.y + (rect.h - fit_h) / 2.0
            else:
                fit_h = rect.h
                fit_w = fit_h * ratio_img
                top = rect.y
                left = rect.x + (rect.w - fit_w) / 2.0
            pic = slide.shapes.add_picture(str(p), Inches(left), Inches(top), Inches(fit_w), Inches(fit_h))
            pic.name = name
            return pic
        except Exception as exc:
            empty_message = f"Failed to load image '{p.name}': {exc}"

    frame = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(rect.x),
        Inches(rect.y),
        Inches(rect.w),
        Inches(rect.h),
    )
    frame.name = f"{name} (Missing Image Diagnostic)"
    frame.fill.solid()
    frame.fill.fore_color.rgb = tokens["bg"]
    frame.line.color.rgb = tokens["warning_border"]
    frame.line.width = Pt(1.5)
    tf = frame.text_frame
    tf.word_wrap = True
    para = tf.paragraphs[0]
    para.text = empty_message
    para.alignment = PP_ALIGN.CENTER
    para.font.name = fonts["body"]
    para.font.size = Pt(13)
    para.font.color.rgb = tokens["warning_ink"]
    return frame


def add_line_connector(
    slide,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    color_rgb,
    *,
    width_pt: float = 2.0,
    name: str = "Connector",
):
    """Create a native editable PowerPoint connector between two points (in inches)."""
    conn = slide.shapes.add_connector(
        MSO_CONNECTOR.STRAIGHT,
        Inches(x1),
        Inches(y1),
        Inches(x2),
        Inches(y2),
    )
    conn.name = name
    conn.line.color.rgb = color_rgb
    conn.line.width = Pt(width_pt)
    return conn

