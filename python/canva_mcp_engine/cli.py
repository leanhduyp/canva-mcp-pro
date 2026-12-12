"""Command-line JSON bridge for the modular Canva MCP Pro Python engine."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from .auditor import audit_deck
from .datascience import generate_datascience_deck
from .core.io_utils import (
    atomic_save_pptx,
    deck_file_lock,
    ensure_slide,
    open_or_create_presentation,
    restore_backup,
)
from .declarative.ops import execute_declarative_operations
from .layouts import ALL_LAYOUT_BUILDERS
from .pipeline import run_presentation_pipeline
from .render.renderer import render_all_slides, render_slide_to_png
from .render.visual_qa import render_and_verify_with_feedback


def _load_payload(input_file: str | None) -> dict[str, Any]:
    if input_file:
        text = Path(input_file).read_text(encoding="utf-8")
    else:
        text = sys.stdin.read()
    if not text.strip():
        return {}
    return json.loads(text)


def handle_build_slide(payload: dict[str, Any]) -> dict[str, Any]:
    """Build or replace one layout slide atomically with advisory locking and backup."""
    layout_type = payload.get("layoutType")
    if layout_type not in ALL_LAYOUT_BUILDERS:
        raise ValueError(f"Unsupported layoutType '{layout_type}'.")

    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")

    slide_number = int(payload.get("slideNumber", 1))
    width_in = float(payload.get("widthInches", 20.0))
    height_in = float(payload.get("heightInches", 11.25))
    backup = bool(payload.get("backup", True))

    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, width_inches=width_in, height_inches=height_in)
        slide = ensure_slide(prs, slide_number)
        meta = ALL_LAYOUT_BUILDERS[layout_type](slide, prs, payload)
        save_info = atomic_save_pptx(prs, ppt_path, backup=backup)

    return {"ok": True, "slideNumber": slide_number, "meta": meta, **save_info}


def handle_build_batch(payload: dict[str, Any]) -> dict[str, Any]:
    """Open presentation once, render multiple slides in a single transaction, and save atomically."""
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    slides_spec = payload.get("slides") or []
    if not slides_spec:
        raise ValueError("slides list must not be empty.")

    width_in = float(payload.get("widthInches", 20.0))
    height_in = float(payload.get("heightInches", 11.25))
    backup = bool(payload.get("backup", True))

    rendered: list[dict[str, Any]] = []
    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, width_inches=width_in, height_inches=height_in)
        for item in slides_spec:
            lt = item.get("layoutType")
            if lt not in ALL_LAYOUT_BUILDERS:
                raise ValueError(f"Unsupported layoutType '{lt}'.")
            sn = int(item.get("slideNumber", 1))
            slide = ensure_slide(prs, sn)
            meta = ALL_LAYOUT_BUILDERS[lt](slide, prs, item)
            rendered.append({"slideNumber": sn, "layoutType": lt, **meta})
        save_info = atomic_save_pptx(prs, ppt_path, backup=backup)

    return {"ok": True, "renderedSlides": rendered, **save_info}


def handle_trim_slides(payload: dict[str, Any]) -> dict[str, Any]:
    """Trim slides beyond maxSlides atomically."""
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    max_slides = int(payload.get("maxSlides", 20))
    if max_slides < 1:
        raise ValueError("maxSlides must be >= 1.")

    with deck_file_lock(ppt_path):
        prs = open_or_create_presentation(ppt_path, must_exist=True)
        while len(prs.slides) > max_slides:
            idx = len(prs.slides) - 1
            r_id = prs.slides._sldIdLst[idx].rId
            prs.part.drop_rel(r_id)
            del prs.slides._sldIdLst[idx]
        save_info = atomic_save_pptx(prs, ppt_path, backup=bool(payload.get("backup", True)))

    return {"ok": True, **save_info}


def handle_restore_backup(payload: dict[str, Any]) -> dict[str, Any]:
    """Restore a presentation from backup safely under lock."""
    ppt_path = payload.get("presentationPath")
    backup_path = payload.get("backupPath")
    if not ppt_path or not backup_path:
        raise ValueError("Both presentationPath and backupPath are required.")
    with deck_file_lock(ppt_path):
        restore_backup(backup_path, ppt_path)
    return {
        "ok": True,
        "presentationPath": str(Path(ppt_path).resolve()),
        "restoredFrom": str(Path(backup_path).resolve()),
    }


def handle_audit_deck(payload: dict[str, Any]) -> dict[str, Any]:
    """Audit a presentation deck without modifying it."""
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")
    return audit_deck(
        ppt_path,
        slop_words=payload.get("slopWords"),
        expected_presenter=payload.get("expectedPresenter"),
        require_presenter=bool(payload.get("requirePresenter", False)),
        min_body_font_pt=float(payload.get("minBodyFontPt", 16.0)),
        min_dense_font_pt=float(payload.get("minDenseFontPt", 12.0)),
        max_words_per_slide=int(payload.get("maxWordsPerSlide", 120)),
    )


def handle_render_slide(payload: dict[str, Any]) -> dict[str, Any]:
    """Render a presentation slide to PNG via LibreOffice headless + PyMuPDF/Poppler."""
    ppt_path = payload.get("presentationPath")
    out_path = payload.get("outputPath")
    if not ppt_path or not out_path:
        raise ValueError("Both presentationPath and outputPath are required.")
    return render_slide_to_png(
        ppt_path,
        int(payload.get("slideNumber", 1)),
        out_path,
        width=int(payload.get("width", 1920)),
        height=int(payload.get("height", 1080)),
    )


def handle_render_all_slides(payload: dict[str, Any]) -> dict[str, Any]:
    """Render all slides in a deck to PNGs (+ optional PDF and contact sheet) in one LibreOffice pass."""
    ppt_path = payload.get("presentationPath")
    out_dir = payload.get("outputDir")
    if not ppt_path or not out_dir:
        raise ValueError("Both presentationPath and outputDir are required.")
    return render_all_slides(
        ppt_path,
        out_dir,
        width=int(payload.get("width", 1920)),
        height=int(payload.get("height", 1080)),
        pdf_output_path=payload.get("pdfPath"),
        contact_sheet_path=payload.get("contactSheetPath"),
        contact_cols=int(payload.get("contactCols", 4)),
    )


def handle_visual_qa_render(payload: dict[str, Any]) -> dict[str, Any]:
    """Render a slide, inspect 10 visual quality checks, and auto-repair up to 3 rounds."""
    ppt_path = payload.get("presentationPath")
    out_path = payload.get("outputPath")
    if not ppt_path or not out_path:
        raise ValueError("Both presentationPath and outputPath are required.")
    return render_and_verify_with_feedback(
        ppt_path,
        int(payload.get("slideNumber", 1)),
        out_path,
        width=int(payload.get("width", 1920)),
        height=int(payload.get("height", 1080)),
        auto_repair=bool(payload.get("autoRepair", True)),
        max_rounds=int(payload.get("maxRounds", 3)),
    )


COMMANDS = {
    "build_slide": handle_build_slide,
    "build_batch": handle_build_batch,
    "run_pipeline": run_presentation_pipeline,
    "generate_datascience_deck": generate_datascience_deck,
    "declarative_ops": execute_declarative_operations,
    "trim_slides": handle_trim_slides,
    "restore_backup": handle_restore_backup,
    "audit_deck": handle_audit_deck,
    "render_slide": handle_render_slide,
    "render_all_slides": handle_render_all_slides,
    "visual_qa_render": handle_visual_qa_render,
}


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Canva MCP Pro Python Engine CLI")
    parser.add_argument("--command", required=True, choices=sorted(COMMANDS.keys()))
    parser.add_argument("--input", required=False, help="Optional JSON input file path (defaults to stdin)")
    args = parser.parse_args(argv)

    try:
        payload = _load_payload(args.input)
        result = COMMANDS[args.command](payload)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as exc:
        err_payload = {
            "ok": False,
            "errorType": type(exc).__name__,
            "error": str(exc),
        }
        print(json.dumps(err_payload, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
