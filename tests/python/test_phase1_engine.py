"""Phase 1 real verification tests for the modular Python presentation engine."""

from __future__ import annotations

import concurrent.futures
import json
from pathlib import Path

import pptx
import pytest
from PIL import Image

from canva_mcp_engine.cli import handle_build_slide, main as cli_main
from canva_mcp_engine.core.io_utils import (
    atomic_save_pptx,
    deck_file_lock,
    file_sha256,
    open_or_create_presentation,
    restore_backup,
)
from canva_mcp_engine.declarative.ops import execute_declarative_operations
from canva_mcp_engine.render.renderer import find_soffice_executable, render_slide_to_png


def _all_slide_text(slide) -> str:
    parts: list[str] = []
    for sh in slide.shapes:
        if sh.has_text_frame:
            t = sh.text_frame.text.strip()
            if t:
                parts.append(t)
        if getattr(sh, "has_table", False):
            for row in sh.table.rows:
                for cell in row.cells:
                    ct = cell.text.strip()
                    if ct:
                        parts.append(ct)
    return "\n".join(parts)


def test_all_10_phase1_layouts_build_and_reopen(tmp_path: Path) -> None:
    ppt_file = tmp_path / "all_10_layouts.pptx"

    payloads = [
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Quarterly Engineering Review",
            "subtitle": "Q4 Metrics & Architecture",
        },
        {
            "layoutType": "kpi_dashboard",
            "presentationPath": str(ppt_file),
            "slideNumber": 2,
            "title": "System Reliability KPIs",
            "kpiMetrics": [
                {"label": "CRITICAL_BUGS", "value": 0, "subtext": "Zero P0 regressions", "status": "success"},
                {"label": "DELTA_MS", "value": -12.5, "subtext": "Latency change", "status": "normal"},
            ],
        },
        {
            "layoutType": "card_comparison",
            "presentationPath": str(ppt_file),
            "slideNumber": 3,
            "title": "Model Configurations",
            "columns": [
                {"badge": "Baseline", "paramVal": "depth=None", "valScore": "88.0%", "desc": "Unpruned"},
                {"badge": "Pruned", "isHero": True, "paramVal": "alpha=0.01", "valScore": "91.5%", "desc": "Balanced"},
            ],
        },
        {
            "layoutType": "split_architecture",
            "presentationPath": str(ppt_file),
            "slideNumber": 4,
            "title": "Two-Stage Ingestion",
            "leftPanel": {"header": "Stage 1", "points": [{"title": "Parse:", "desc": "Validate CSV"}]},
            "rightPanel": {"header": "Stage 2", "points": [{"title": "Render:", "desc": "Generate PPTX"}]},
        },
        {
            "layoutType": "pipeline_flow",
            "presentationPath": str(ppt_file),
            "slideNumber": 5,
            "title": "Build Pipeline",
            "steps": [
                {"stepNumber": "01", "title": "Ingest", "desc": "Read JSON"},
                {"stepNumber": "02", "title": "Plan", "desc": "Compute grid", "isHero": True},
                {"stepNumber": "03", "title": "Export", "desc": "Atomic save"},
            ],
        },
        {
            "layoutType": "confusion_matrix",
            "presentationPath": str(ppt_file),
            "slideNumber": 6,
            "title": "Binary Classifier Confusion Matrix",
            "matrix": {
                "tp": {"value": 8, "label": "TP"},
                "fp": {"value": 2, "label": "FP"},
                "fn": {"value": 2, "label": "FN"},
                "tn": {"value": 10, "label": "TN"},
            },
        },
        {
            "layoutType": "native_chart",
            "presentationPath": str(ppt_file),
            "slideNumber": 7,
            "title": "Quarterly Output Trend",
            "chartType": "column",
            "categories": ["Q1", "Q2", "Q3"],
            "series": [{"name": "Throughput", "values": [0, 45, 90]}],
            "sidePanel": {"header": "Notes", "points": [{"title": "Zero baseline:", "desc": "Q1 started at 0"}]},
        },
        {
            "layoutType": "process_timeline",
            "presentationPath": str(ppt_file),
            "slideNumber": 8,
            "title": "Release Timeline",
            "steps": [
                {"stepNumber": 1, "label": "Audit", "description": "Inspect codebase"},
                {"stepNumber": 2, "label": "Fix", "description": "Resolve P0 defects", "isHero": True},
                {"stepNumber": 3, "label": "Verify", "description": "Run tests"},
            ],
        },
        {
            "layoutType": "swot_matrix",
            "presentationPath": str(ppt_file),
            "slideNumber": 9,
            "title": "Platform SWOT",
            "strengths": ["Deterministic rendering"],
            "weaknesses": ["Requires LibreOffice for PNGs"],
            "opportunities": ["Canva import workflow"],
            "threats": ["API rate limits"],
        },
        {
            "layoutType": "team_grid",
            "presentationPath": str(ppt_file),
            "slideNumber": 10,
            "title": "Contributors",
            "offlineOnly": True,
            "members": [
                {"name": "Alice Nguyen", "role": "Systems Engineer", "bio": "Storage & locking"},
                {"name": "Bao Tran", "role": "Data Engineer", "bio": "CSV & statistics"},
            ],
        },
    ]

    for payload in payloads:
        res = handle_build_slide(payload)
        assert res["ok"] is True

    prs = pptx.Presentation(str(ppt_file))
    assert len(prs.slides) == 10

    # Verify zero & negative preservation on slide 2 (KPI)
    s2_text = _all_slide_text(prs.slides[1])
    assert "0" in s2_text
    assert "-12.5" in s2_text
    assert "100.0%" not in s2_text

    # Verify no hardcoded personal presenter / org text on cover or any slide
    for slide in prs.slides:
        txt = _all_slide_text(slide)
        assert "Lê Anh Duy" not in txt
        assert "Ban Chỉ Đạo Dự Án" not in txt
        assert "10,000 MẪU" not in txt

    # Verify Confusion Matrix (22 samples) calculates total 22 and adds zero fake metrics
    s6_text = _all_slide_text(prs.slides[5])
    assert "22 MẪU" in s6_text
    assert "10,000" not in s6_text
    for forbidden in ("Accuracy", "Precision", "Recall", "F1-score", "Sensitivity"):
        assert forbidden not in s6_text


def test_confusion_matrix_handles_zero_counts(tmp_path: Path) -> None:
    ppt_file = tmp_path / "cm_zero.pptx"
    handle_build_slide(
        {
            "layoutType": "confusion_matrix",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Perfect Classifier",
            "matrix": {
                "tp": {"value": 15, "label": "TP"},
                "fp": {"value": 0, "label": "FP"},
                "fn": {"value": 0, "label": "FN"},
                "tn": {"value": 7, "label": "TN"},
            },
        }
    )
    prs = pptx.Presentation(str(ppt_file))
    txt = _all_slide_text(prs.slides[0])
    assert "22 MẪU" in txt
    assert "\n0\n" in f"\n{txt}\n"


def test_atomic_save_backup_and_restore(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ppt_file = tmp_path / "atomic.pptx"
    handle_build_slide(
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Original Version",
        }
    )
    orig_hash = file_sha256(ppt_file)
    assert orig_hash is not None

    # Update slide 1 -> backup created automatically
    res2 = handle_build_slide(
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Modified Version",
        }
    )
    assert res2["backup"] is not None
    backup_path = Path(res2["backup"]["backupPath"])
    assert backup_path.is_file()
    assert res2["backup"]["sha256"] == orig_hash

    # Simulate save failure inside atomic_save_pptx -> original file remains untouched
    prs = open_or_create_presentation(ppt_file)

    def broken_save(_path: str) -> None:
        Path(_path).write_bytes(b"not-a-valid-pptx")

    monkeypatch.setattr(prs, "save", broken_save)
    hash_before_fail = file_sha256(ppt_file)
    with pytest.raises(Exception):
        atomic_save_pptx(prs, ppt_file, backup=True)
    assert file_sha256(ppt_file) == hash_before_fail

    # Restore from backup -> exact SHA-256 restored
    restore_backup(backup_path, ppt_file)
    assert file_sha256(ppt_file) == orig_hash


def test_targeted_declarative_ops_preserve_existing_shapes_and_other_slides(tmp_path: Path) -> None:
    ppt_file = tmp_path / "targeted.pptx"
    handle_build_slide(
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Untouched Slide One",
        }
    )
    handle_build_slide(
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 2,
            "title": "Target Slide Two",
        }
    )
    prs_before = pptx.Presentation(str(ppt_file))
    s1_shapes_before = len(prs_before.slides[0].shapes)
    s2_shapes_before = len(prs_before.slides[1].shapes)

    res = execute_declarative_operations(
        {
            "presentationPath": str(ppt_file),
            "slideNumber": 2,
            "operations": [
                {"action": "add_textbox", "params": {"name": "AddedNote", "text": "Targeted Note", "x": 1.5, "y": 5.5}},
                {"action": "update_text", "params": {"shapeName": "AddedNote", "text": "Updated Targeted Note"}},
                {"action": "move_element", "params": {"shapeName": "AddedNote", "x": 2.0, "y": 6.0}},
            ],
        }
    )
    assert res["shapesBefore"] == s2_shapes_before
    assert res["shapesAfter"] == s2_shapes_before + 1

    prs_after = pptx.Presentation(str(ppt_file))
    # Slide 1 completely untouched
    assert len(prs_after.slides[0].shapes) == s1_shapes_before
    assert "Untouched Slide One" in _all_slide_text(prs_after.slides[0])
    # Slide 2 preserved existing shapes + added/updated targeted textbox
    assert "Target Slide Two" in _all_slide_text(prs_after.slides[1])
    assert "Updated Targeted Note" in _all_slide_text(prs_after.slides[1])


def test_concurrent_locks_prevent_corruption(tmp_path: Path) -> None:
    ppt_file = tmp_path / "concurrent.pptx"
    handle_build_slide(
        {
            "layoutType": "cover",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Concurrent Base",
        }
    )

    def worker(idx: int) -> None:
        with deck_file_lock(ppt_file, timeout_sec=15.0):
            prs = open_or_create_presentation(ppt_file, must_exist=True)
            slide = prs.slides[0]
            tb = slide.shapes.add_textbox(0, 0, 100000, 100000)
            tb.text_frame.paragraphs[0].text = f"worker-{idx}"
            atomic_save_pptx(prs, ppt_file, backup=False)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(worker, range(6)))

    prs = pptx.Presentation(str(ppt_file))
    txt = _all_slide_text(prs.slides[0])
    for i in range(6):
        assert f"worker-{i}" in txt


def test_libreoffice_real_rendering_produces_non_blank_png(tmp_path: Path) -> None:
    soffice = find_soffice_executable()
    if not soffice:
        pytest.skip("LibreOffice executable not available")

    ppt_file = tmp_path / "render_check.pptx"
    png_file = tmp_path / "slide1.png"
    handle_build_slide(
        {
            "layoutType": "kpi_dashboard",
            "presentationPath": str(ppt_file),
            "slideNumber": 1,
            "title": "Real Render Verification Tiếng Việt",
            "kpiMetrics": [
                {"label": "ZERO VALUE", "value": 0, "subtext": "Kiểm chứng 0", "status": "success"},
                {"label": "GROWTH", "value": "42.5%", "subtext": "Số liệu thật", "status": "normal"},
            ],
        }
    )
    meta = render_slide_to_png(str(ppt_file), 1, str(png_file))
    assert meta["ok"] is True
    assert png_file.is_file()
    with Image.open(png_file) as im:
        assert im.size == (1920, 1080)
        # Ensure not a uniform blank image
        extrema = im.convert("RGB").getextrema()
        assert any(lo < hi for lo, hi in extrema)


def test_cli_json_stdin_rejects_malformed_input(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import io

    payload = json.dumps(
        {
            "layoutType": "kpi_dashboard",
            "presentationPath": str(tmp_path / "bad.pptx"),
            "slideNumber": 1,
            "title": "Missing KPIs",
            "kpiMetrics": [],
        }
    )
    monkeypatch.setattr("sys.stdin", io.StringIO(payload))
    code = cli_main(["--command", "build_slide"])
    assert code == 1
