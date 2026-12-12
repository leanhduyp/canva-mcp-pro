"""Comprehensive OOXML presentation lifecycle operations (create, open, paginate, inspect, duplicate, move, delete, theme, validate, export, backup)."""

from __future__ import annotations

import copy
import shutil
from pathlib import Path
from typing import Any

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt

from .core.io_utils import (
    BACKUP_DIR_NAME,
    atomic_save_pptx,
    file_sha256,
    create_backup,
    deck_file_lock,
    ensure_slide,
    open_or_create_presentation,
    restore_backup,
)
from .core.palette import resolve_palette_tokens
from .core.typography import resolve_font_name


def _slide_title(slide) -> str:
    for sh in slide.shapes:
        name = str(getattr(sh, "name", "") or "")
        if "Title" in name and getattr(sh, "has_text_frame", False):
            t = sh.text_frame.text.strip()
            if t:
                return t
    for sh in slide.shapes:
        if getattr(sh, "has_text_frame", False):
            t = sh.text_frame.text.strip().splitlines()[0] if sh.text_frame.text.strip() else ""
            if t:
                return t
    return ""


def _summarize_shape(sh, detail_level: str) -> dict[str, Any]:
    info: dict[str, Any] = {
        "shapeId": sh.shape_id,
        "shapeName": sh.name,
        "hasTextFrame": bool(getattr(sh, "has_text_frame", False)),
        "hasTable": bool(getattr(sh, "has_table", False)),
        "hasChart": bool(getattr(sh, "has_chart", False)),
        "isPicture": sh.shape_type == 13,
    }
    if detail_level in ("standard", "detailed"):
        info["boundsInches"] = {
            "x": round(sh.left.inches, 2),
            "y": round(sh.top.inches, 2),
            "w": round(sh.width.inches, 2),
            "h": round(sh.height.inches, 2),
        }
        if info["hasTextFrame"]:
            txt = sh.text_frame.text or ""
            info["textPreview"] = txt if detail_level == "detailed" else txt[:160]
    if detail_level == "detailed" and info["hasTable"]:
        info["tableSize"] = {"rows": len(sh.table.rows), "cols": len(sh.table.columns)}
    if detail_level == "detailed" and info["hasChart"]:
        info["chartType"] = str(sh.chart.chart_type)
    return info


def op_presentation_create(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    p = Path(ppt_path).resolve()
    overwrite = bool(payload.get("overwrite", False))
    if p.exists() and not overwrite:
        raise FileExistsError(f"Presentation already exists at '{p}'. Pass overwrite=true to replace it.")

    width_in = float(payload.get("widthInches", 20.0))
    height_in = float(payload.get("heightInches", 11.25))
    with deck_file_lock(str(p)):
        prs = Presentation()
        prs.slide_width = Inches(width_in)
        prs.slide_height = Inches(height_in)
        if payload.get("title"):
            from .layouts import ALL_LAYOUT_BUILDERS

            slide = ensure_slide(prs, 1)
            ALL_LAYOUT_BUILDERS["cover"](slide, prs, payload)
        save_info = atomic_save_pptx(prs, str(p), backup=False)

    return {"ok": True, "created": True, "widthInches": width_in, "heightInches": height_in, **save_info}


def op_presentation_open(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    p = Path(ppt_path).resolve()
    if not p.is_file():
        raise FileNotFoundError(f"Presentation not found: '{p}'")
    prs = Presentation(str(p))
    titles = [_slide_title(s) or f"Slide {i}" for i, s in enumerate(prs.slides, start=1)]
    return {
        "ok": True,
        "presentationPath": str(p),
        "slideCount": len(prs.slides),
        "widthInches": round(prs.slide_width.inches, 3),
        "heightInches": round(prs.slide_height.inches, 3),
        "fileSizeBytes": p.stat().st_size,
        "sha256": file_sha256(p),
        "titles": titles[:25],
    }


def op_presentation_list_slides(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    p = Path(ppt_path).resolve()
    prs = open_or_create_presentation(str(p), must_exist=True)
    offset = max(0, int(payload.get("offset", 0)))
    limit = max(1, min(int(payload.get("limit", 20)), 100))
    detail = str(payload.get("detailLevel") or "summary")

    total = len(prs.slides)
    items: list[dict[str, Any]] = []
    for idx in range(offset, min(total, offset + limit)):
        slide = prs.slides[idx]
        shapes = list(slide.shapes)
        entry: dict[str, Any] = {
            "slideNumber": idx + 1,
            "title": _slide_title(slide),
            "shapeCount": len(shapes),
            "hasChart": any(getattr(sh, "has_chart", False) for sh in shapes),
            "hasTable": any(getattr(sh, "has_table", False) for sh in shapes),
            "hasPicture": any(sh.shape_type == 13 for sh in shapes),
        }
        if detail in ("standard", "detailed"):
            entry["shapeNames"] = [sh.name for sh in shapes[:30]]
            entry["wordCount"] = sum(
                len((sh.text_frame.text or "").split())
                for sh in shapes
                if getattr(sh, "has_text_frame", False)
            )
        if detail == "detailed":
            entry["shapes"] = [_summarize_shape(sh, "detailed") for sh in shapes]
        items.append(entry)

    next_offset = offset + limit if (offset + limit) < total else None
    return {
        "ok": True,
        "presentationPath": str(p),
        "totalSlides": total,
        "offset": offset,
        "limit": limit,
        "nextOffset": next_offset,
        "slides": items,
    }


def op_presentation_get_slide(payload: dict[str, Any]) -> dict[str, Any]:
    from .core.geometry import validate_rendered_slide_shapes

    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    sn = int(payload.get("slideNumber", 1))
    detail = str(payload.get("detailLevel") or "standard")
    p = Path(ppt_path).resolve()
    prs = open_or_create_presentation(str(p), must_exist=True)
    if sn < 1 or sn > len(prs.slides):
        raise IndexError(f"Slide {sn} out of range (1..{len(prs.slides)}).")
    slide = prs.slides[sn - 1]
    geom = validate_rendered_slide_shapes(slide, prs)
    return {
        "ok": True,
        "presentationPath": str(p),
        "slideNumber": sn,
        "title": _slide_title(slide),
        "shapeCount": len(slide.shapes),
        "shapes": [_summarize_shape(sh, detail) for sh in slide.shapes],
        "geometry": geom,
    }


def op_presentation_duplicate_slide(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    src_num = int(payload.get("sourceSlideNumber", 1))
    target_num = payload.get("targetSlideNumber")

    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, must_exist=True)
        total = len(prs.slides)
        if src_num < 1 or src_num > total:
            raise IndexError(f"sourceSlideNumber {src_num} out of range (1..{total}).")
        src_slide = prs.slides[src_num - 1]
        blank_layout = prs.slide_layouts[6] if len(prs.slide_layouts) > 6 else prs.slide_layouts[0]
        dst_slide = prs.slides.add_slide(blank_layout)

        # Clear blank placeholder shapes on destination and deep-copy non-rel shapes; re-embed images cleanly
        for el in list(dst_slide.shapes._spTree):
            if el.tag.endswith("nvGrpSpPr") or el.tag.endswith("grpSpPr"):
                continue
            dst_slide.shapes._spTree.remove(el)

        for sh in src_slide.shapes:
            if sh.shape_type == 13:
                # Re-embed picture image bytes safely via python-pptx so relationship rIds are valid
                import io

                img_stream = io.BytesIO(sh.image.blob)
                pic = dst_slide.shapes.add_picture(img_stream, sh.left, sh.top, sh.width, sh.height)
                pic.name = sh.name
            elif not getattr(sh, "has_chart", False):
                dst_slide.shapes._spTree.append(copy.deepcopy(sh._element))

        new_idx = len(prs.slides) - 1
        final_pos = int(target_num) if target_num is not None else src_num + 1
        final_pos = max(1, min(final_pos, len(prs.slides)))
        if final_pos != len(prs.slides):
            sld_list = prs.slides._sldIdLst
            el = sld_list[new_idx]
            sld_list.remove(el)
            sld_list.insert(final_pos - 1, el)

        save_info = atomic_save_pptx(prs, ppt_path, backup=bool(payload.get("backup", True)))

    return {
        "ok": True,
        "sourceSlideNumber": src_num,
        "newSlideNumber": final_pos,
        **save_info,
    }


def op_presentation_move_slide(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    from_num = int(payload.get("fromSlideNumber", 1))
    to_num = int(payload.get("toSlideNumber", 1))

    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, must_exist=True)
        total = len(prs.slides)
        if from_num < 1 or from_num > total or to_num < 1 or to_num > total:
            raise IndexError(f"Slide indices ({from_num} -> {to_num}) out of range (1..{total}).")
        sld_list = prs.slides._sldIdLst
        el = sld_list[from_num - 1]
        sld_list.remove(el)
        sld_list.insert(to_num - 1, el)
        save_info = atomic_save_pptx(prs, ppt_path, backup=bool(payload.get("backup", True)))

    return {"ok": True, "fromSlideNumber": from_num, "toSlideNumber": to_num, **save_info}


def op_presentation_delete_slide(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    sn = int(payload.get("slideNumber", 1))

    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, must_exist=True)
        total = len(prs.slides)
        if sn < 1 or sn > total:
            raise IndexError(f"slideNumber {sn} out of range (1..{total}).")
        if total <= 1 and not bool(payload.get("allowEmpty", False)):
            raise ValueError("Refusing to delete the only remaining slide unless allowEmpty=true.")
        r_id = prs.slides._sldIdLst[sn - 1].rId
        prs.part.drop_rel(r_id)
        del prs.slides._sldIdLst[sn - 1]
        save_info = atomic_save_pptx(prs, ppt_path, backup=bool(payload.get("backup", True)))

    return {"ok": True, "deletedSlideNumber": sn, **save_info}


def op_presentation_apply_theme(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    tokens = resolve_palette_tokens(payload.get("palette"))
    font_name = resolve_font_name(payload.get("fontName")) if payload.get("fontName") else None
    target_slides = payload.get("slideNumbers")

    updated_slides: list[int] = []
    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, must_exist=True)
        for idx, slide in enumerate(prs.slides, start=1):
            if target_slides and idx not in target_slides:
                continue
            updated_slides.append(idx)
            for sh in slide.shapes:
                name = str(getattr(sh, "name", "") or "")
                if name == "Native Canvas Background":
                    sh.fill.solid()
                    sh.fill.fore_color.rgb = tokens["surface"]
                elif name == "Top Accent Bar":
                    sh.fill.solid()
                    sh.fill.fore_color.rgb = tokens["accent"]
                if font_name and getattr(sh, "has_text_frame", False):
                    for p in sh.text_frame.paragraphs:
                        if p.font.name:
                            p.font.name = font_name
                        for r in p.runs:
                            r.font.name = font_name
        save_info = atomic_save_pptx(prs, ppt_path, backup=bool(payload.get("backup", True)))

    return {"ok": True, "slidesUpdated": updated_slides, "fontApplied": font_name, **save_info}


def op_presentation_validate(payload: dict[str, Any]) -> dict[str, Any]:
    from .auditor import audit_deck
    from .core.geometry import validate_rendered_slide_shapes

    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    p = Path(ppt_path).resolve()
    audit = audit_deck(
        str(p),
        min_body_font_pt=float(payload.get("minBodyFontPt", 10.5)),
        min_dense_font_pt=float(payload.get("minDenseFontPt", 9.0)),
    )
    prs = Presentation(str(p))
    geom_reports = [
        {"slideNumber": idx, **validate_rendered_slide_shapes(s, prs)}
        for idx, s in enumerate(prs.slides, start=1)
    ]
    geom_failures = [g for g in geom_reports if not g["ok"]]
    return {
        "ok": audit["overallStatus"] in ("EXCELLENT", "PASSED") and len(geom_failures) == 0,
        "presentationPath": str(p),
        "slideCount": len(prs.slides),
        "geometryFailuresCount": len(geom_failures),
        "geometryReports": geom_reports,
        "audit": audit,
    }


def op_presentation_backup(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    p = Path(ppt_path).resolve()
    if not p.is_file():
        raise FileNotFoundError(f"Presentation not found: '{p}'")
    if payload.get("backupPath"):
        dst = Path(payload["backupPath"]).resolve()
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dst)
        info = {"backupPath": str(dst), "sha256": file_sha256(dst)}
    else:
        info = create_backup(str(p))
        if not info:
            raise RuntimeError("Failed to create presentation backup.")
    return {"ok": True, "presentationPath": str(p), **info}


def op_presentation_export_pptx(payload: dict[str, Any]) -> dict[str, Any]:
    ppt_path = payload.get("presentationPath")
    out_path = payload.get("outputPath")
    if not ppt_path or not out_path:
        raise ValueError("Both presentationPath and outputPath are required.")
    src = Path(ppt_path).resolve()
    dst = Path(out_path).resolve()
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)
    return {"ok": True, "format": "pptx", "outputPath": str(dst), "sha256": file_sha256(dst)}


def op_presentation_update_element(payload: dict[str, Any]) -> dict[str, Any]:
    """Convenience single-element updater translating high-level fields to declarative operations."""
    from .declarative.ops import execute_declarative_operations

    ops = payload.get("operations")
    if ops:
        return execute_declarative_operations(payload)

    selector: dict[str, Any] = {}
    for k in ("shapeName", "elementId", "shapeIndex"):
        if payload.get(k) is not None:
            selector[k] = payload[k]

    built_ops: list[dict[str, Any]] = []
    if payload.get("x") is not None or payload.get("y") is not None or payload.get("dx") is not None or payload.get("dy") is not None:
        built_ops.append({"action": "move_element", "params": {**selector, **{k: payload[k] for k in ("x", "y", "dx", "dy") if payload.get(k) is not None}}})
    if payload.get("w") is not None or payload.get("h") is not None or payload.get("width") is not None or payload.get("height") is not None:
        built_ops.append({"action": "resize_element", "params": {**selector, **{k: payload[k] for k in ("w", "h", "width", "height") if payload.get(k) is not None}}})
    if payload.get("text") is not None or payload.get("fontSize") is not None or payload.get("fontName") is not None or payload.get("color") is not None or payload.get("bold") is not None:
        if payload.get("text") is not None:
            built_ops.append({"action": "update_text", "params": {**selector, **{k: payload[k] for k in ("text", "fontSize", "fontName", "color", "bold") if payload.get(k) is not None}}})
    if not built_ops:
        raise ValueError("Supply operations[] or at least one property update (text, x, y, w, h, ...).")

    return execute_declarative_operations(
        {
            "presentationPath": payload.get("presentationPath"),
            "slideNumber": payload.get("slideNumber", 1),
            "operations": built_ops,
            "palette": payload.get("palette"),
            "backup": payload.get("backup", True),
        }
    )


PRESENTATION_COMMANDS = {
    "presentation_create": op_presentation_create,
    "presentation_open": op_presentation_open,
    "presentation_list_slides": op_presentation_list_slides,
    "presentation_get_slide": op_presentation_get_slide,
    "presentation_duplicate_slide": op_presentation_duplicate_slide,
    "presentation_move_slide": op_presentation_move_slide,
    "presentation_delete_slide": op_presentation_delete_slide,
    "presentation_apply_theme": op_presentation_apply_theme,
    "presentation_validate": op_presentation_validate,
    "presentation_backup": op_presentation_backup,
    "presentation_export_pptx": op_presentation_export_pptx,
    "presentation_update_element": op_presentation_update_element,
}
