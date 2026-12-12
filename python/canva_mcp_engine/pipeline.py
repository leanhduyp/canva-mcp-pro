"""Eight-stage presentation rendering pipeline:
Structured Content -> Data Validation -> Layout Planner -> Geometry Engine
-> Style Engine -> PPTX Renderer -> Visual Validator -> Export.
"""

from __future__ import annotations

from typing import Any

from .auditor import audit_deck
from .core.geometry import plan_paginated_chunks, validate_rendered_slide_shapes
from .core.io_utils import atomic_save_pptx, deck_file_lock, ensure_slide, open_or_create_presentation
from .core.palette import resolve_palette_tokens
from .core.typography import get_typography_fonts
from .layouts import ALL_LAYOUT_BUILDERS


def validate_structured_content(spec: dict[str, Any]) -> list[dict[str, Any]]:
    """Stage 1-2: Validate input deck specification and normalize slide items without fabricating values."""
    if not spec.get("presentationPath"):
        raise ValueError("presentationPath is required.")
    slides = spec.get("slides")
    if not isinstance(slides, list) or not slides:
        raise ValueError("slides must be a non-empty list.")

    normalized: list[dict[str, Any]] = []
    for idx, slide in enumerate(slides, start=1):
        if not isinstance(slide, dict):
            raise ValueError(f"Slide entry #{idx} must be an object.")
        lt = slide.get("layoutType")
        if lt not in ALL_LAYOUT_BUILDERS:
            raise ValueError(f"Slide #{idx} has unsupported layoutType '{lt}'.")
        normalized.append(dict(slide))
    return normalized


def plan_content_aware_slides(slides: list[dict[str, Any]], width_in: float = 20.0, height_in: float = 11.25) -> list[dict[str, Any]]:
    """Stage 3: Split oversized reference/TOC/dataset-column slides into continuation slides automatically."""
    sx = width_in / 20.0
    sy = height_in / 11.25
    planned: list[dict[str, Any]] = []

    for item in slides:
        lt = item["layoutType"]
        if lt == "references" and len(item.get("references") or []) > 12:
            chunks = plan_paginated_chunks(
                item["references"],
                avail_width_in=17.5 * sx,
                avail_height_in=8.2 * sy,
                font_pt=12.0,
                max_items_per_slide=12,
                text_extractor=lambda r: r.get("citation", str(r)) if isinstance(r, dict) else str(r),
            )
            for c_idx, chunk in enumerate(chunks, start=1):
                clone = dict(item)
                clone["references"] = chunk
                if c_idx > 1 and clone.get("title"):
                    clone["title"] = f"{clone['title']} (cont. {c_idx})"
                planned.append(clone)
        elif lt == "table_of_contents" and len(item.get("sections") or item.get("items") or []) > 10:
            key = "sections" if item.get("sections") else "items"
            chunks = plan_paginated_chunks(
                item[key],
                avail_width_in=17.5 * sx,
                avail_height_in=8.2 * sy,
                font_pt=14.0,
                max_items_per_slide=10,
                text_extractor=lambda s: s.get("title", str(s)) if isinstance(s, dict) else str(s),
            )
            for c_idx, chunk in enumerate(chunks, start=1):
                clone = dict(item)
                clone[key] = chunk
                if c_idx > 1 and clone.get("title"):
                    clone["title"] = f"{clone['title']} ({c_idx}/{len(chunks)})"
                planned.append(clone)
        elif lt == "dataset_overview" and len(item.get("columns") or []) > 14:
            chunks = [item["columns"][i : i + 12] for i in range(0, len(item["columns"]), 12)]
            for c_idx, chunk in enumerate(chunks, start=1):
                clone = dict(item)
                clone["columns"] = chunk
                if c_idx > 1 and clone.get("title"):
                    clone["title"] = f"{clone['title']} (Schema {c_idx}/{len(chunks)})"
                planned.append(clone)
        else:
            planned.append(item)

    # Assign sequential 1-based slideNumber unless explicit non-overlapping overrides match single batch
    start_num = int(planned[0].get("slideNumber", 1)) if planned else 1
    if len(planned) > len(slides) or any("slideNumber" not in s for s in planned):
        for offset, s in enumerate(planned):
            s["slideNumber"] = start_num + offset
    return planned


def run_presentation_pipeline(spec: dict[str, Any]) -> dict[str, Any]:
    """Execute the full end-to-end local rendering pipeline in a single file transaction."""
    normalized = validate_structured_content(spec)
    ppt_path = str(spec["presentationPath"])
    width_in = float(spec.get("widthInches", 20.0))
    height_in = float(spec.get("heightInches", 11.25))
    backup = bool(spec.get("backup", True))
    default_palette = spec.get("palette")
    default_typo = spec.get("typography")

    # Stage 3-5: Plan + attach unified style tokens
    planned = plan_content_aware_slides(normalized, width_in=width_in, height_in=height_in)
    for s in planned:
        if default_palette and not s.get("palette"):
            s["palette"] = default_palette
        if default_typo and not s.get("typography"):
            s["typography"] = default_typo
        # Validate palette tokens + fonts cleanly before writing
        resolve_palette_tokens(s.get("palette"))
        get_typography_fonts(s.get("typography"))

    # Stage 6: Single-open PPTX rendering + atomic save
    slide_reports: list[dict[str, Any]] = []
    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, width_inches=width_in, height_inches=height_in)
        for item in planned:
            sn = int(item.get("slideNumber", 1))
            slide = ensure_slide(prs, sn)
            meta = ALL_LAYOUT_BUILDERS[item["layoutType"]](slide, prs, item)
            if "geometry" not in meta:
                meta["geometry"] = validate_rendered_slide_shapes(slide, prs)
            slide_reports.append({"slideNumber": sn, **meta})
        save_info = atomic_save_pptx(prs, ppt_path, backup=backup)

    # Stage 7: Post-write deck structural & font audit
    audit = audit_deck(
        ppt_path,
        min_body_font_pt=float(spec.get("minBodyFontPt", 10.5)),
        min_dense_font_pt=float(spec.get("minDenseFontPt", 9.0)),
    )

    return {
        "ok": True,
        "pipelineStages": [
            "structured_content",
            "data_validation",
            "layout_planner",
            "geometry_engine",
            "style_engine",
            "pptx_renderer",
            "visual_validator",
            "export",
        ],
        "plannedSlideCount": len(planned),
        "slides": slide_reports,
        "audit": audit,
        **save_info,
    }
