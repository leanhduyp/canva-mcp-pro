"""Shared slide canvas setup, value formatting, and shape management utilities."""

from __future__ import annotations

from typing import Any

from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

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
    banner_h = h_in if h_in is not None else 1.35 * sy
    banner_y = y_in if y_in is not None else (layout_ctx["h_in"] - banner_h - 0.55 * sy)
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
