"""10-point post-render visual QA inspection and up-to-3-round geometric auto-repair feedback loop."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches, Pt

from ..core.geometry import Rect, fit_font_size, validate_rendered_slide_shapes
from ..core.io_utils import atomic_save_pptx, deck_file_lock
from ..core.palette import contrast_ratio, ensure_accessible_fg
from ..core.typography import get_installed_fonts, resolve_font_name
from .renderer import render_slide_to_png


def _shape_bg_rgb(shape, fallback_rgb: tuple[int, int, int]) -> tuple[int, int, int]:
    try:
        if shape.fill.type == 1 and shape.fill.fore_color and shape.fill.fore_color.rgb:
            c = shape.fill.fore_color.rgb
            return (int(c[0]), int(c[1]), int(c[2]))
    except Exception:
        pass
    return fallback_rgb


def _slide_surface_rgb(slide) -> tuple[int, int, int]:
    for sh in slide.shapes:
        if getattr(sh, "name", "") == "Native Canvas Background":
            return _shape_bg_rgb(sh, (248, 250, 252))
    return (248, 250, 252)


def run_slide_visual_qa(
    presentation_path: str,
    slide_number: int,
    png_path: str,
    *,
    expected_width: int = 1920,
    expected_height: int = 1080,
) -> dict[str, Any]:
    """Execute all 10 mandatory post-render visual quality checks and build a structured QA report."""
    out_png = Path(png_path)
    checks: dict[str, Any] = {}
    issues: list[dict[str, Any]] = []

    # 1. File exists
    exists = out_png.is_file()
    checks["fileExists"] = {"pass": exists, "path": str(out_png), "bytes": out_png.stat().st_size if exists else 0}
    if not exists:
        issues.append({"check": "fileExists", "severity": "error", "message": f"Rendered PNG missing at '{out_png}'."})

    # 2. Valid PNG image + 3. Image dimensions + 4. Blank slide detection
    valid_img = False
    dims_ok = False
    non_blank = False
    img_w, img_h = 0, 0
    pixel_std = 0.0
    if exists:
        try:
            with Image.open(out_png) as im:
                im.verify()
            with Image.open(out_png) as im:
                rgb_im = im.convert("RGB")
                img_w, img_h = rgb_im.size
                valid_img = True
                dims_ok = (img_w >= min(640, expected_width) and img_h >= min(360, expected_height))
                arr = np.asarray(rgb_im, dtype=np.float32)
                pixel_std = float(np.std(arr))
                # Downsampled unique colors to verify visible foreground shapes vs empty background
                small = rgb_im.resize((160, 90))
                uniq_colors = int(len(np.unique(np.asarray(small).reshape(-1, 3), axis=0)))
                non_blank = pixel_std > 4.0 and uniq_colors >= 4
        except Exception as exc:
            issues.append({"check": "validImage", "severity": "error", "message": f"Invalid PNG image: {exc}"})

    checks["validImage"] = {"pass": valid_img}
    checks["dimensions"] = {"pass": dims_ok, "width": img_w, "height": img_h, "expectedWidth": expected_width, "expectedHeight": expected_height}
    checks["blankSlide"] = {"pass": non_blank, "pixelStd": round(pixel_std, 2), "isBlank": not non_blank}
    if exists and not dims_ok:
        issues.append({"check": "dimensions", "severity": "error", "message": f"Image dimensions {img_w}x{img_h} below expected {expected_width}x{expected_height}."})
    if valid_img and not non_blank:
        issues.append({"check": "blankSlide", "severity": "error", "message": f"Slide appears blank or visually empty (pixelStd={pixel_std:.2f})."})

    # 5-9. Inspect real PPTX slide shapes, bounds, contrast, and installed fonts
    prs = Presentation(str(Path(presentation_path).resolve()))
    if slide_number < 1 or slide_number > len(prs.slides):
        raise IndexError(f"Slide {slide_number} out of range (1..{len(prs.slides)}).")
    slide = prs.slides[slide_number - 1]
    geom = validate_rendered_slide_shapes(slide, prs)

    checks["textOverflow"] = {"pass": geom["overflowCount"] == 0, "violations": geom["overflows"]}
    checks["shapeOverlap"] = {"pass": geom["collisionCount"] == 0, "violations": geom["collisions"]}
    checks["outOfBounds"] = {"pass": geom["outOfBoundsCount"] == 0, "violations": geom["outOfBounds"]}
    for item in geom["overflows"]:
        issues.append({"check": "textOverflow", "severity": "error", **item})
    for item in geom["collisions"]:
        issues.append({"check": "shapeOverlap", "severity": "error", **item})
    for item in geom["outOfBounds"]:
        issues.append({"check": "outOfBounds", "severity": "error", **item})

    # 8. WCAG Contrast audit across slide shapes
    surface_rgb = _slide_surface_rgb(slide)
    contrast_violations: list[dict[str, Any]] = []
    missing_fonts: list[dict[str, Any]] = []
    installed_fonts = {f.lower() for f in get_installed_fonts()}

    for idx, sh in enumerate(slide.shapes):
        name = str(getattr(sh, "name", "") or f"shape_{idx}")
        if not getattr(sh, "has_text_frame", False):
            continue
        bg_rgb = _shape_bg_rgb(sh, surface_rgb)
        for p in sh.text_frame.paragraphs:
            runs = list(p.runs) if p.runs else [p]
            for r in runs:
                txt = getattr(r, "text", "") or ""
                if not txt.strip():
                    continue
                fname = r.font.name or p.font.name
                if fname and installed_fonts and fname.lower() not in installed_fonts:
                    missing_fonts.append({"shapeName": name, "fontName": fname})
                fg_rgb = None
                try:
                    if r.font.color and r.font.color.rgb:
                        c = r.font.color.rgb
                        fg_rgb = (int(c[0]), int(c[1]), int(c[2]))
                except Exception:
                    fg_rgb = None
                if fg_rgb is not None:
                    fsize = r.font.size.pt if r.font.size else (p.font.size.pt if p.font.size else 14.0)
                    min_req = 3.0 if (fsize >= 18.0 or r.font.bold) else 4.5
                    cr = contrast_ratio(fg_rgb, bg_rgb)
                    if cr < min_req:
                        contrast_violations.append(
                            {
                                "shapeName": name,
                                "contrastRatio": round(cr, 2),
                                "requiredRatio": min_req,
                                "fgRgb": list(fg_rgb),
                                "bgRgb": list(bg_rgb),
                            }
                        )

    checks["contrast"] = {"pass": len(contrast_violations) == 0, "violations": contrast_violations}
    for cv in contrast_violations:
        issues.append({"check": "contrast", "severity": "error", **cv})

    dedup_missing = sorted({(m["shapeName"], m["fontName"]) for m in missing_fonts})
    checks["missingFont"] = {
        "pass": len(dedup_missing) == 0,
        "violations": [{"shapeName": s, "fontName": f} for s, f in dedup_missing],
    }
    for s, f in dedup_missing:
        issues.append({"check": "missingFont", "severity": "warning", "shapeName": s, "fontName": f})

    overall_pass = all(
        checks[k]["pass"]
        for k in ("fileExists", "validImage", "dimensions", "blankSlide", "textOverflow", "shapeOverlap", "outOfBounds", "contrast")
    )
    checks["qualityReport"] = {
        "pass": overall_pass and checks["missingFont"]["pass"],
        "visualPass": overall_pass,
        "issueCount": len(issues),
        "errorCount": sum(1 for i in issues if i["severity"] == "error"),
        "warningCount": sum(1 for i in issues if i["severity"] == "warning"),
    }

    return {
        "pass": checks["qualityReport"]["pass"],
        "visualPass": overall_pass,
        "slideNumber": slide_number,
        "checks": checks,
        "issues": issues,
    }


def auto_repair_slide_layout(presentation_path: str, slide_number: int, qa_report: dict[str, Any]) -> dict[str, Any]:
    """Apply targeted geometric, contrast, font, and overflow repairs directly on PPTX shapes."""
    ppt_file = Path(presentation_path).resolve()
    repairs: list[str] = []

    with deck_file_lock(str(ppt_file)):
        prs = Presentation(str(ppt_file))
        slide = prs.slides[slide_number - 1]
        canvas_w = prs.slide_width.inches
        canvas_h = prs.slide_height.inches
        surface_rgb = _slide_surface_rgb(slide)
        checks = qa_report["checks"]

        # Map shapes by name
        overflow_names = {v["label"] for v in checks["textOverflow"]["violations"]}
        oob_names = {v["label"] for v in checks["outOfBounds"]["violations"]}
        contrast_names = {v["shapeName"] for v in checks["contrast"]["violations"]}
        missing_font_names = {v["shapeName"] for v in checks["missingFont"]["violations"]}
        overlap_pairs = checks["shapeOverlap"]["violations"]

        for idx, sh in enumerate(slide.shapes):
            name = str(getattr(sh, "name", "") or f"shape_{idx}")

            # 1. Repair Out-Of-Bounds by clamping cleanly inside safe margins
            if name in oob_names:
                rect = Rect(sh.left.inches, sh.top.inches, sh.width.inches, sh.height.inches, label=name)
                clamped = rect.clamp_to_canvas(canvas_w, canvas_h, margin_x=0.35, margin_y=0.32)
                sh.left = Inches(clamped.x)
                sh.top = Inches(clamped.y)
                sh.width = Inches(clamped.w)
                sh.height = Inches(clamped.h)
                repairs.append(f"clamped_oob:{name}")

            # 2. Repair Text Overflow by shrinking run font sizes to fit shape height
            if name in overflow_names and getattr(sh, "has_text_frame", False):
                full_txt = sh.text_frame.text or ""
                if full_txt.strip():
                    cur_pt = 16.0
                    for p in sh.text_frame.paragraphs:
                        if p.font.size is not None:
                            cur_pt = max(cur_pt, p.font.size.pt)
                        for r in p.runs:
                            if r.font.size is not None:
                                cur_pt = max(cur_pt, r.font.size.pt)
                    fitted = fit_font_size(full_txt, sh.width.inches, sh.height.inches, base_pt=cur_pt, min_pt=9.0)
                    for p in sh.text_frame.paragraphs:
                        if p.font.size is not None and p.font.size.pt > fitted:
                            p.font.size = Pt(fitted)
                        for r in p.runs:
                            if r.font.size is not None and r.font.size.pt > fitted:
                                r.font.size = Pt(fitted)
                    repairs.append(f"shrunk_font:{name}->{fitted}pt")

            # 3. Repair Contrast by flipping low-contrast foreground RGB to WCAG-compliant ink
            if name in contrast_names and getattr(sh, "has_text_frame", False):
                bg_rgb = _shape_bg_rgb(sh, surface_rgb)
                fixed_col = ensure_accessible_fg(bg_rgb, (15, 23, 42), min_ratio=4.5)
                for p in sh.text_frame.paragraphs:
                    for r in p.runs:
                        if r.text.strip():
                            r.font.color.rgb = fixed_col
                repairs.append(f"fixed_contrast:{name}")

            # 4. Repair Missing Font by substituting resolved OS Vietnamese-safe font
            if name in missing_font_names and getattr(sh, "has_text_frame", False):
                for p in sh.text_frame.paragraphs:
                    if p.font.name:
                        p.font.name = resolve_font_name(p.font.name)
                    for r in p.runs:
                        if r.font.name:
                            r.font.name = resolve_font_name(r.font.name)
                repairs.append(f"substituted_font:{name}")

        # 5. Repair Shape Overlaps by nudging colliding shapeB vertically below shapeA or separating horizontally
        if overlap_pairs:
            by_name = {str(getattr(s, "name", "") or f"shape_{i}"): s for i, s in enumerate(slide.shapes)}
            for col in overlap_pairs:
                sh_a = by_name.get(col["shapeA"])
                sh_b = by_name.get(col["shapeB"])
                if sh_a is None or sh_b is None:
                    continue
                target_top = sh_a.top.inches + sh_a.height.inches + 0.16
                if target_top + sh_b.height.inches <= canvas_h - 0.30:
                    sh_b.top = Inches(target_top)
                    repairs.append(f"separated_overlap:{col['shapeB']}")
                elif sh_a.left.inches + sh_a.width.inches + 0.16 + sh_b.width.inches <= canvas_w - 0.30:
                    sh_b.left = Inches(sh_a.left.inches + sh_a.width.inches + 0.16)
                    repairs.append(f"separated_overlap_x:{col['shapeB']}")
                else:
                    # Shrink height of A cleanly above B
                    avail_a = max(0.5, sh_b.top.inches - sh_a.top.inches - 0.14)
                    sh_a.height = Inches(avail_a)
                    repairs.append(f"resized_overlap:{col['shapeA']}")

        if repairs:
            atomic_save_pptx(prs, str(ppt_file), backup=True)

    return {"repaired": len(repairs) > 0, "repairs": repairs}


def render_and_verify_with_feedback(
    presentation_path: str,
    slide_number: int,
    output_png_path: str,
    *,
    width: int = 1920,
    height: int = 1080,
    auto_repair: bool = True,
    max_rounds: int = 3,
) -> dict[str, Any]:
    """Render PPTX slide -> run 10 QA checks -> auto-repair & re-render up to max_rounds (default 3)."""
    rounds_limit = max(1, min(int(max_rounds), 3))
    history: list[dict[str, Any]] = []
    final_qa: dict[str, Any] | None = None
    render_meta: dict[str, Any] = {}

    for round_idx in range(1, rounds_limit + 1):
        render_meta = render_slide_to_png(
            presentation_path,
            slide_number,
            output_png_path,
            width=width,
            height=height,
        )
        qa = run_slide_visual_qa(
            presentation_path,
            slide_number,
            output_png_path,
            expected_width=width,
            expected_height=height,
        )
        final_qa = qa
        entry: dict[str, Any] = {"round": round_idx, "pass": qa["pass"], "visualPass": qa["visualPass"], "issueCount": len(qa["issues"])}

        if qa["pass"] or not auto_repair or round_idx == rounds_limit:
            history.append(entry)
            break

        repair_res = auto_repair_slide_layout(presentation_path, slide_number, qa)
        entry["repairs"] = repair_res["repairs"]
        history.append(entry)
        if not repair_res["repaired"]:
            # Nothing automatically repairable left
            break

    status = "PASSED" if (final_qa and final_qa["pass"]) else ("VISUAL_ONLY_PASSED" if (final_qa and final_qa["visualPass"]) else "QUALITY_WARNINGS")
    return {
        "ok": bool(final_qa and final_qa["visualPass"]),
        "status": status,
        "outputPath": str(Path(output_png_path).resolve()),
        "slideNumber": slide_number,
        "renderer": render_meta.get("renderer"),
        "roundsExecuted": len(history),
        "maxRounds": rounds_limit,
        "history": history,
        "qaReport": final_qa,
    }
