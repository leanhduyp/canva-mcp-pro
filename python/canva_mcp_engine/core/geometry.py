"""Geometry engine for grid positioning, text measurement, collision/overflow checks, and pagination."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Sequence


@dataclass(frozen=True)
class Rect:
    """Axis-aligned rectangle in inches."""

    x: float
    y: float
    w: float
    h: float
    label: str = ""
    group: str = "foreground"

    @property
    def right(self) -> float:
        return self.x + self.w

    @property
    def bottom(self) -> float:
        return self.y + self.h

    @property
    def area(self) -> float:
        return max(0.0, self.w) * max(0.0, self.h)

    @property
    def center_x(self) -> float:
        return self.x + self.w / 2.0

    @property
    def center_y(self) -> float:
        return self.y + self.h / 2.0

    def inset(self, pad_x: float, pad_y: float | None = None) -> "Rect":
        py = pad_x if pad_y is None else pad_y
        return Rect(
            x=self.x + pad_x,
            y=self.y + py,
            w=max(0.05, self.w - 2.0 * pad_x),
            h=max(0.05, self.h - 2.0 * py),
            label=self.label,
            group=self.group,
        )

    def intersection_area(self, other: "Rect", tolerance: float = 0.015) -> float:
        ix1 = max(self.x, other.x)
        iy1 = max(self.y, other.y)
        ix2 = min(self.right, other.right)
        iy2 = min(self.bottom, other.bottom)
        if ix2 - ix1 <= tolerance or iy2 - iy1 <= tolerance:
            return 0.0
        return (ix2 - ix1) * (iy2 - iy1)

    def intersects(self, other: "Rect", tolerance: float = 0.015) -> bool:
        return self.intersection_area(other, tolerance=tolerance) > 0.0

    def contains(self, other: "Rect", tolerance: float = 0.06) -> bool:
        return (
            self.x - tolerance <= other.x
            and self.y - tolerance <= other.y
            and self.right + tolerance >= other.right
            and self.bottom + tolerance >= other.bottom
        )

    def is_within_canvas(
        self,
        canvas_w: float,
        canvas_h: float,
        margin_x: float = 0.35,
        margin_y: float = 0.25,
        tolerance: float = 0.03,
    ) -> bool:
        return (
            self.x >= margin_x - tolerance
            and self.y >= margin_y - tolerance
            and self.right <= canvas_w - margin_x + tolerance
            and self.bottom <= canvas_h - margin_y + tolerance
        )

    def clamp_to_canvas(
        self,
        canvas_w: float,
        canvas_h: float,
        margin_x: float = 0.35,
        margin_y: float = 0.25,
    ) -> "Rect":
        x = max(margin_x, min(self.x, canvas_w - margin_x - 0.2))
        y = max(margin_y, min(self.y, canvas_h - margin_y - 0.2))
        w = min(self.w, canvas_w - margin_x - x)
        h = min(self.h, canvas_h - margin_y - y)
        return Rect(x=x, y=y, w=max(0.2, w), h=max(0.2, h), label=self.label, group=self.group)


ROLE_TYPOGRAPHY_PRESETS: dict[str, tuple[float, float]] = {
    # (base_pt at 20x11.25 canvas, min_pt)
    "cover_title": (50.0, 24.0),
    "section_title": (42.0, 22.0),
    "slide_title": (28.0, 16.0),
    "kpi_value": (40.0, 20.0),
    "subtitle": (18.0, 11.5),
    "card_title": (18.0, 11.0),
    "body": (14.5, 10.5),
    "table_header": (12.5, 9.5),
    "table_cell": (11.5, 9.0),
    "caption": (11.5, 9.0),
    "citation": (12.0, 9.5),
    "quote_text": (30.0, 16.0),
}


@lru_cache(maxsize=8)
def _load_pil_font_path(font_name: str | None) -> str | None:
    try:
        from matplotlib import font_manager

        if font_name:
            for entry in font_manager.fontManager.ttflist:
                if entry.name.lower() == font_name.lower() and entry.fname:
                    return entry.fname
        for fallback in ("DejaVu Sans", "Calibri", "Arial", "Liberation Sans", "Noto Sans"):
            for entry in font_manager.fontManager.ttflist:
                if entry.name.lower() == fallback.lower() and entry.fname:
                    return entry.fname
    except Exception:
        pass
    return None


def measure_text_width_pt(text: str, font_pt: float, font_name: str | None = None) -> float:
    """Measure single-line text width in points using PIL TTF metrics or average-glyph heuristic."""
    if not text:
        return 0.0
    try:
        from PIL import ImageFont

        font_path = _load_pil_font_path(font_name)
        if font_path:
            # Render metrics at 2x scale for sub-point precision and divide back.
            pil_font = ImageFont.truetype(font_path, max(8, int(round(font_pt))))
            bbox = pil_font.getbbox(text)
            return float(max(0, bbox[2] - bbox[0]))
    except Exception:
        pass

    # Deterministic typographic fallback (captures uppercase/wide glyphs + Vietnamese diacritics)
    width = 0.0
    for ch in text:
        if ch in (" ", "\t"):
            width += font_pt * 0.28
        elif ch in ("i", "l", "I", "1", ".", ",", ":", ";", "|", "!", "'"):
            width += font_pt * 0.30
        elif ch in ("m", "w", "M", "W", "@", "%", "Đ"):
            width += font_pt * 0.82
        elif ch.isupper():
            width += font_pt * 0.65
        else:
            width += font_pt * 0.54
    return width


def wrap_text_lines(
    text: str,
    width_in: float,
    font_pt: float,
    font_name: str | None = None,
) -> list[str]:
    """Word-wrap text deterministically into physical lines for a box width in inches."""
    max_width_pt = max(12.0, width_in * 72.0)
    paragraphs = str(text or "").splitlines() or [""]
    lines: list[str] = []

    for para in paragraphs:
        stripped = para.strip()
        if not stripped:
            lines.append("")
            continue
        words = stripped.split(" ")
        current = ""
        for w in words:
            candidate = w if not current else f"{current} {w}"
            if measure_text_width_pt(candidate, font_pt, font_name) <= max_width_pt:
                current = candidate
            else:
                if current:
                    lines.append(current)
                    current = w
                else:
                    # Break very long unspaced token (URLs/hashes) cleanly by width
                    chunk = ""
                    for ch in w:
                        if measure_text_width_pt(chunk + ch, font_pt, font_name) <= max_width_pt or not chunk:
                            chunk += ch
                        else:
                            lines.append(chunk)
                            chunk = ch
                    current = chunk
        if current:
            lines.append(current)

    return lines or [""]


def estimate_text_height_in(
    text: str,
    width_in: float,
    font_pt: float,
    *,
    line_spacing: float = 1.25,
    padding_y_in: float = 0.14,
    font_name: str | None = None,
) -> float:
    """Estimate vertical space (in inches) required for wrapped text inside width_in."""
    lines = wrap_text_lines(text, width_in, font_pt, font_name)
    line_h_in = (font_pt * line_spacing) / 72.0
    return len(lines) * line_h_in + padding_y_in


def fit_font_size(
    text: str,
    width_in: float,
    height_in: float,
    *,
    base_pt: float = 16.0,
    min_pt: float = 9.5,
    line_spacing: float = 1.22,
    padding_x_in: float = 0.16,
    padding_y_in: float = 0.14,
    font_name: str | None = None,
) -> float:
    """Shrink font size within [min_pt, base_pt] so wrapped text fits within (width_in, height_in)."""
    avail_w = max(0.3, width_in - padding_x_in)
    avail_h = max(0.2, height_in - padding_y_in)
    pt = float(base_pt)
    while pt > min_pt:
        needed_h = estimate_text_height_in(
            text, avail_w, pt, line_spacing=line_spacing, padding_y_in=0.0, font_name=font_name
        )
        if needed_h <= avail_h:
            return round(pt, 1)
        pt = round(pt - 0.5, 1)
    return float(min_pt)


def grid_columns(
    bounds: Rect,
    count: int,
    gap_x: float = 0.25,
    ratios: Sequence[float] | None = None,
    labels: Sequence[str] | None = None,
) -> list[Rect]:
    """Subdivide bounds horizontally into N columns using uniform or weighted ratios."""
    if count <= 0:
        return []
    weights = list(ratios) if ratios and len(ratios) == count else [1.0] * count
    total_weight = sum(weights) or float(count)
    usable_w = max(0.2, bounds.w - max(0, count - 1) * gap_x)
    rects: list[Rect] = []
    cur_x = bounds.x
    for idx, wt in enumerate(weights):
        cw = usable_w * (wt / total_weight)
        lbl = labels[idx] if labels and idx < len(labels) else f"col_{idx + 1}"
        rects.append(Rect(x=cur_x, y=bounds.y, w=cw, h=bounds.h, label=lbl))
        cur_x += cw + gap_x
    return rects


def grid_rows(
    bounds: Rect,
    count: int,
    gap_y: float = 0.22,
    ratios: Sequence[float] | None = None,
    labels: Sequence[str] | None = None,
) -> list[Rect]:
    """Subdivide bounds vertically into N rows using uniform or weighted ratios."""
    if count <= 0:
        return []
    weights = list(ratios) if ratios and len(ratios) == count else [1.0] * count
    total_weight = sum(weights) or float(count)
    usable_h = max(0.2, bounds.h - max(0, count - 1) * gap_y)
    rects: list[Rect] = []
    cur_y = bounds.y
    for idx, wt in enumerate(weights):
        rh = usable_h * (wt / total_weight)
        lbl = labels[idx] if labels and idx < len(labels) else f"row_{idx + 1}"
        rects.append(Rect(x=bounds.x, y=cur_y, w=bounds.w, h=rh, label=lbl))
        cur_y += rh + gap_y
    return rects


def grid_matrix(
    bounds: Rect,
    cols: int,
    rows: int,
    gap_x: float = 0.28,
    gap_y: float = 0.24,
) -> list[list[Rect]]:
    """Build a rows x cols matrix of evenly spaced grid cells inside bounds."""
    row_bands = grid_rows(bounds, rows, gap_y=gap_y)
    return [grid_columns(rband, cols, gap_x=gap_x) for rband in row_bands]


def plan_paginated_chunks(
    items: Sequence[Any],
    *,
    avail_width_in: float,
    avail_height_in: float,
    font_pt: float = 13.5,
    item_padding_y_in: float = 0.22,
    max_items_per_slide: int = 10,
    text_extractor=None,
) -> list[list[Any]]:
    """Split items across slides when cumulative rendered height exceeds avail_height_in."""
    if not items:
        return []
    extractor = text_extractor or (lambda item: str(item))
    chunks: list[list[Any]] = []
    current_chunk: list[Any] = []
    current_h = 0.0

    for item in items:
        txt = extractor(item)
        item_h = estimate_text_height_in(
            txt,
            max(0.5, avail_width_in - 0.25),
            font_pt,
            padding_y_in=item_padding_y_in,
        )
        exceeds_height = current_chunk and (current_h + item_h > avail_height_in)
        exceeds_count = len(current_chunk) >= max_items_per_slide
        if exceeds_height or exceeds_count:
            chunks.append(current_chunk)
            current_chunk = [item]
            current_h = item_h
        else:
            current_chunk.append(item)
            current_h += item_h

    if current_chunk:
        chunks.append(current_chunk)
    return chunks


@dataclass
class TrackedBox:
    rect: Rect
    text: str = ""
    font_pt: float = 14.0
    check_overflow: bool = True
    allow_overlap: bool = False


@dataclass
class GeometryReport:
    ok: bool
    collisions: list[dict[str, Any]] = field(default_factory=list)
    overflows: list[dict[str, Any]] = field(default_factory=list)
    out_of_bounds: list[dict[str, Any]] = field(default_factory=list)
    alignment_warnings: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "collisionCount": len(self.collisions),
            "overflowCount": len(self.overflows),
            "outOfBoundsCount": len(self.out_of_bounds),
            "alignmentWarningCount": len(self.alignment_warnings),
            "collisions": self.collisions,
            "overflows": self.overflows,
            "outOfBounds": self.out_of_bounds,
            "alignmentWarnings": self.alignment_warnings,
        }


class LayoutRectTracker:
    """Tracks rendered shapes on a slide and runs collision, overflow, safe-margin, and alignment validation."""

    def __init__(
        self,
        canvas_w: float,
        canvas_h: float,
        safe_margin_x: float = 0.45,
        safe_margin_y: float = 0.30,
    ) -> None:
        self.canvas_w = canvas_w
        self.canvas_h = canvas_h
        self.safe_margin_x = safe_margin_x
        self.safe_margin_y = safe_margin_y
        self.boxes: list[TrackedBox] = []

    def add(
        self,
        rect: Rect,
        *,
        text: str = "",
        font_pt: float = 14.0,
        check_overflow: bool = True,
        allow_overlap: bool = False,
    ) -> Rect:
        self.boxes.append(
            TrackedBox(
                rect=rect,
                text=text,
                font_pt=font_pt,
                check_overflow=check_overflow,
                allow_overlap=allow_overlap,
            )
        )
        return rect

    def validate(self) -> GeometryReport:
        collisions: list[dict[str, Any]] = []
        overflows: list[dict[str, Any]] = []
        oob: list[dict[str, Any]] = []
        align_warnings: list[dict[str, Any]] = []

        for idx, b in enumerate(self.boxes):
            if not b.rect.is_within_canvas(
                self.canvas_w,
                self.canvas_h,
                margin_x=self.safe_margin_x,
                margin_y=self.safe_margin_y,
            ):
                oob.append(
                    {
                        "label": b.rect.label or f"shape_{idx}",
                        "bounds": [
                            round(b.rect.x, 2),
                            round(b.rect.y, 2),
                            round(b.rect.right, 2),
                            round(b.rect.bottom, 2),
                        ],
                        "canvas": [round(self.canvas_w, 2), round(self.canvas_h, 2)],
                    }
                )

            if b.check_overflow and b.text.strip():
                needed_h = estimate_text_height_in(
                    b.text,
                    max(0.25, b.rect.w - 0.16),
                    b.font_pt,
                    padding_y_in=0.10,
                )
                if needed_h > b.rect.h + 0.12:
                    overflows.append(
                        {
                            "label": b.rect.label or f"shape_{idx}",
                            "estimatedHeightIn": round(needed_h, 2),
                            "boxHeightIn": round(b.rect.h, 2),
                            "fontPt": b.font_pt,
                        }
                    )

        n = len(self.boxes)
        for i in range(n):
            a = self.boxes[i]
            if a.allow_overlap:
                continue
            for j in range(i + 1, n):
                b = self.boxes[j]
                if b.allow_overlap:
                    continue
                inter = a.rect.intersection_area(b.rect, tolerance=0.04)
                if inter > 0.05:
                    # Parent container panels without overlapping foreground text can legally contain child shapes
                    a_frames_b = a.rect.contains(b.rect) and not a.text.strip()
                    b_frames_a = b.rect.contains(a.rect) and not b.text.strip()
                    if not (a_frames_b or b_frames_a):
                        collisions.append(
                            {
                                "shapeA": a.rect.label or f"shape_{i}",
                                "shapeB": b.rect.label or f"shape_{j}",
                                "overlapAreaSqIn": round(inter, 3),
                            }
                        )
                # Flag tiny unintended X or Y misalignments between sibling cards
                dx = abs(a.rect.x - b.rect.x)
                dy = abs(a.rect.y - b.rect.y)
                if 0.015 < dx < 0.07:
                    align_warnings.append(
                        {
                            "axis": "x",
                            "deltaIn": round(dx, 3),
                            "shapeA": a.rect.label or f"shape_{i}",
                            "shapeB": b.rect.label or f"shape_{j}",
                        }
                    )
                if 0.015 < dy < 0.07:
                    align_warnings.append(
                        {
                            "axis": "y",
                            "deltaIn": round(dy, 3),
                            "shapeA": a.rect.label or f"shape_{i}",
                            "shapeB": b.rect.label or f"shape_{j}",
                        }
                    )

        ok = not collisions and not overflows and not oob
        return GeometryReport(
            ok=ok,
            collisions=collisions,
            overflows=overflows,
            out_of_bounds=oob,
            alignment_warnings=align_warnings,
        )


def validate_rendered_slide_shapes(slide, prs) -> dict[str, Any]:
    """Inspect real rendered python-pptx shapes on a slide for bounds and foreground collisions."""
    canvas_w = prs.slide_width.inches
    canvas_h = prs.slide_height.inches
    tracker = LayoutRectTracker(canvas_w, canvas_h, safe_margin_x=0.25, safe_margin_y=0.15)
    for idx, sh in enumerate(slide.shapes):
        name = str(getattr(sh, "name", "") or f"shape_{idx}")
        if name == "Native Canvas Background" or "Background" in name or "Accent Band" in name:
            continue
        w = sh.width.inches
        h = sh.height.inches
        # Connectors, thin rules (< 0.15"), full-bleed decorative accents, and container backdrops
        is_backdrop = (
            h < 0.25
            or w < 0.25
            or "cxnSp" in sh._element.tag
            or name.startswith("Architecture Layer ")
            or name == "Matrix Backing Card"
            or name == "Timeline Axis"
            or "Accent" in name
        )
        if is_backdrop:
            # Skip safe-margin OOB only for full-bleed chrome that touches 0..canvas; still reject outside canvas
            if Rect(sh.left.inches, sh.top.inches, w, h, label=name).is_within_canvas(canvas_w, canvas_h, margin_x=0.0, margin_y=0.0):
                continue
        txt = ""
        font_pt = 14.0
        if getattr(sh, "has_text_frame", False) and not getattr(sh, "has_table", False) and not getattr(sh, "has_chart", False):
            txt = sh.text_frame.text or ""
            for p in sh.text_frame.paragraphs:
                if p.font.size is not None:
                    font_pt = p.font.size.pt
                    break
                for r in p.runs:
                    if r.font.size is not None:
                        font_pt = r.font.size.pt
                        break
        tracker.add(
            Rect(sh.left.inches, sh.top.inches, w, h, label=name),
            text=txt,
            font_pt=font_pt,
            check_overflow=bool(txt.strip()) and not is_backdrop and "Title" not in name,
            allow_overlap=is_backdrop,
        )
    return tracker.validate().to_dict()

