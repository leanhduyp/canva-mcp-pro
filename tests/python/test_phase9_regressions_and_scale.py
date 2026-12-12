"""Phase 9 mandatory regression, scale (10/20/50 slides), visual diff, isolation, and error tests."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from pptx import Presentation

from canva_mcp_engine.auditor import audit_deck
from canva_mcp_engine.core.geometry import fit_font_size
from canva_mcp_engine.core.io_utils import file_sha256
from canva_mcp_engine.declarative.ops import execute_declarative_operations
from canva_mcp_engine.layouts import CANONICAL_25_LAYOUTS
from canva_mcp_engine.pipeline import run_presentation_pipeline
from canva_mcp_engine.presentation_ops import op_presentation_open
from canva_mcp_engine.render.renderer import render_slide_to_png


def test_regression_confusion_matrix_22_samples_exact_and_null_safe(tmp_path: Path):
    ppt = tmp_path / "cm22.pptx"
    run_presentation_pipeline(
        {
            "presentationPath": str(ppt),
            "slides": [
                {
                    "layoutType": "confusion_matrix",
                    "title": "Regression CM 22",
                    "matrix": {
                        "tp": {"value": 10, "label": "TP"},
                        "tn": {"value": 9, "label": "TN"},
                        "fp": {"value": 1, "label": "FP"},
                        "fn": {"value": 2, "label": "FN"},
                    },
                },
                {
                    "layoutType": "kpi_dashboard",
                    "title": "Zero and Null Safety",
                    "kpiMetrics": [
                        {"label": "Zero Count", "value": 0},
                        {"label": "Missing Metric", "value": None},
                    ],
                },
            ],
        }
    )
    prs = Presentation(str(ppt))
    s1_txt = "\n".join(sh.text_frame.text for sh in prs.slides[0].shapes if sh.has_text_frame)
    assert "22" in s1_txt
    assert "10,000 MẪU" not in s1_txt
    assert "Lê Anh Duy" not in s1_txt
    assert "Accuracy" not in s1_txt  # Must never invent unprovided metrics

    s2_txt = "\n".join(sh.text_frame.text for sh in prs.slides[1].shapes if sh.has_text_frame)
    assert "0" in s2_txt
    assert "N/A" in s2_txt
    assert "100.0%" not in s2_txt


def test_regression_target_slide_isolation_preserves_other_slides(tmp_path: Path):
    ppt = tmp_path / "isolated.pptx"
    run_presentation_pipeline(
        {
            "presentationPath": str(ppt),
            "slides": [
                {"layoutType": "cover", "title": "Untouched Slide One", "subtitle": "Keep Exact"},
                {"layoutType": "kpi_dashboard", "title": "Target Slide Two", "kpiMetrics": [{"label": "A", "value": 5}, {"label": "B", "value": 10}]},
            ],
        }
    )
    prs_before = Presentation(str(ppt))
    slide1_snapshot = [(sh.name, sh.text_frame.text if sh.has_text_frame else "") for sh in prs_before.slides[0].shapes]

    execute_declarative_operations(
        {
            "presentationPath": str(ppt),
            "slideNumber": 2,
            "operations": [
                {"action": "add_textbox", "params": {"name": "AddedBox", "text": "Targeted Mutation", "x": 1.0, "y": 9.0, "w": 5.0, "h": 0.9}},
            ],
        }
    )

    prs_after = Presentation(str(ppt))
    slide1_after = [(sh.name, sh.text_frame.text if sh.has_text_frame else "") for sh in prs_after.slides[0].shapes]
    assert slide1_after == slide1_snapshot
    s2_names = {sh.name for sh in prs_after.slides[1].shapes}
    assert "AddedBox" in s2_names


def test_regression_10_20_50_slide_decks_single_open_and_reopen(tmp_path: Path):
    for count in (10, 20, 50):
        out_ppt = tmp_path / f"scale_{count}.pptx"
        slides = []
        for idx in range(count):
            mod = idx % 4
            if mod == 0:
                slides.append({"layoutType": "cover" if idx == 0 else "section_divider", "title": f"Slide {idx + 1}", "sectionNumber": f"{idx + 1:02d}"})
            elif mod == 1:
                slides.append({"layoutType": "kpi_dashboard", "title": f"KPI Slide {idx + 1}", "kpiMetrics": [{"label": "Zero", "value": 0}, {"label": "Item", "value": idx + 1}]})
            elif mod == 2:
                slides.append({"layoutType": "quote", "quote": f"Structured visual clarity statement #{idx + 1}.", "author": "Bench Suite"})
            else:
                slides.append({"layoutType": "conclusion", "title": f"Summary {idx + 1}", "summary": f"Milestone {idx + 1}", "contributions": [{"title": "Accuracy", "detail": "Preserved 0"}]})

        res = run_presentation_pipeline({"presentationPath": str(out_ppt), "slides": slides})
        assert res["ok"] is True
        assert res["plannedSlideCount"] == count
        prs = Presentation(str(out_ppt))
        assert len(prs.slides) == count


def test_regression_vietnamese_diacritics_and_long_overflow_text(tmp_path: Path):
    long_vi = (
        "Phân tích hệ thống trình chiếu chuyên nghiệp với tiếng Việt đầy đủ dấu thanh: "
        "Ă Â Đ Ê Ô Ơ Ư, huyền sắc hỏi ngã nặng; kiểm định tràn chữ tự động trên thẻ nội dung dài. "
    ) * 4
    fitted = fit_font_size(long_vi, width_in=6.0, height_in=2.2, base_pt=24.0, min_pt=9.5)
    assert fitted < 20.0

    ppt = tmp_path / "vi_long.pptx"
    res = run_presentation_pipeline(
        {
            "presentationPath": str(ppt),
            "slides": [
                {
                    "layoutType": "results_and_discussion",
                    "title": "Đánh giá tiếng Việt & nội dung dài",
                    "headlineResult": {"metricLabel": "Chỉ số F1", "value": "0,912", "summary": "Đo trên tập kiểm thử độc lập."},
                    "discussionPoints": [
                        {"heading": "Phân tích chi tiết", "body": long_vi},
                    ],
                }
            ],
        }
    )
    assert res["ok"] is True
    assert res["slides"][0]["geometry"]["overflowCount"] == 0


def test_visual_regression_pixel_determinism_and_change_sensitivity(tmp_path: Path):
    ppt_a = tmp_path / "vis_a.pptx"
    ppt_b = tmp_path / "vis_b.pptx"
    ppt_c = tmp_path / "vis_c.pptx"

    spec_same = {
        "slides": [
            {"layoutType": "kpi_dashboard", "title": "Deterministic Visual Check", "kpiMetrics": [{"label": "Errors", "value": 0}, {"label": "Throughput", "value": 420}]},
        ]
    }
    spec_diff = {
        "slides": [
            {"layoutType": "kpi_dashboard", "title": "Modified Title Changed Metric", "kpiMetrics": [{"label": "Errors", "value": 99, "status": "danger"}, {"label": "Throughput", "value": 12}]},
        ]
    }
    run_presentation_pipeline({"presentationPath": str(ppt_a), **spec_same})
    run_presentation_pipeline({"presentationPath": str(ppt_b), **spec_same})
    run_presentation_pipeline({"presentationPath": str(ppt_c), **spec_diff})

    png_a = tmp_path / "a.png"
    png_b = tmp_path / "b.png"
    png_c = tmp_path / "c.png"
    render_slide_to_png(str(ppt_a), 1, str(png_a), width=640, height=360)
    render_slide_to_png(str(ppt_b), 1, str(png_b), width=640, height=360)
    render_slide_to_png(str(ppt_c), 1, str(png_c), width=640, height=360)

    arr_a = np.asarray(Image.open(png_a).convert("RGB"), dtype=np.float32)
    arr_b = np.asarray(Image.open(png_b).convert("RGB"), dtype=np.float32)
    arr_c = np.asarray(Image.open(png_c).convert("RGB"), dtype=np.float32)

    rms_same = float(np.sqrt(np.mean((arr_a - arr_b) ** 2)))
    rms_diff = float(np.sqrt(np.mean((arr_a - arr_c) ** 2)))
    assert rms_same < 1.0
    assert rms_diff > 5.0


def test_missing_file_errors_and_thread_concurrency(tmp_path: Path):
    missing = tmp_path / "does_not_exist.pptx"
    with pytest.raises(FileNotFoundError):
        op_presentation_open({"presentationPath": str(missing)})
    with pytest.raises(FileNotFoundError):
        audit_deck(str(missing))
    with pytest.raises(FileNotFoundError):
        render_slide_to_png(str(missing), 1, str(tmp_path / "out.png"))

    conc_ppt = tmp_path / "concurrent.pptx"
    run_presentation_pipeline({"presentationPath": str(conc_ppt), "slides": [{"layoutType": "cover", "title": "Start"}]})

    def worker(idx: int):
        return execute_declarative_operations(
            {
                "presentationPath": str(conc_ppt),
                "slideNumber": 1,
                "operations": [{"action": "add_textbox", "params": {"name": f"Box_{idx}", "text": f"T{idx}", "x": 1.0, "y": 8.0, "w": 2.0, "h": 0.6}}],
            }
        )

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(worker, range(4)))
    assert all(r["ok"] for r in results)
    prs = Presentation(str(conc_ppt))
    names = {sh.name for sh in prs.slides[0].shapes}
    for i in range(4):
        assert f"Box_{i}" in names
    assert file_sha256(conc_ppt) is not None
    assert len(CANONICAL_25_LAYOUTS) == 25


def test_python_cli_and_presentation_ops_and_loader_coverage(tmp_path: Path):
    import pandas as pd
    from canva_mcp_engine.cli import SUPPORTED_COMMANDS, _dispatch_command, main as cli_main
    from canva_mcp_engine.core.io_utils import BACKUP_DIR_NAME
    from canva_mcp_engine.datascience.loader import load_datascience_input, parse_markdown_table

    assert "presentation_create" in SUPPORTED_COMMANDS
    ppt = tmp_path / "ops_lifecycle.pptx"

    created = _dispatch_command(
        "presentation_create",
        {"presentationPath": str(ppt), "title": "Lifecycle Deck", "subtitle": "Sub"},
    )
    assert created["ok"] is True

    with pytest.raises(FileExistsError):
        _dispatch_command("presentation_create", {"presentationPath": str(ppt)})

    added = _dispatch_command(
        "build_slide",
        {
            "presentationPath": str(ppt),
            "slideNumber": 2,
            "layoutType": "kpi_dashboard",
            "title": "Metrics",
            "kpiMetrics": [{"label": "A", "value": 0}, {"label": "B", "value": -5}],
        },
    )
    assert added["ok"] is True

    batch = _dispatch_command(
        "build_batch",
        {
            "presentationPath": str(ppt),
            "slides": [
                {"slideNumber": 3, "layoutType": "quote", "title": "Quote", "quote": "Evidence first."},
                {"slideNumber": 4, "layoutType": "section_divider", "title": "Section", "sectionNumber": "02"},
            ],
        },
    )
    assert batch["ok"] is True

    opened = _dispatch_command("presentation_open", {"presentationPath": str(ppt)})
    assert opened["slideCount"] == 4

    listed = _dispatch_command(
        "presentation_list_slides",
        {"presentationPath": str(ppt), "offset": 0, "limit": 2, "detailLevel": "detailed"},
    )
    assert listed["nextOffset"] == 2
    assert len(listed["slides"]) == 2

    got = _dispatch_command(
        "presentation_get_slide",
        {"presentationPath": str(ppt), "slideNumber": 2, "detailLevel": "detailed"},
    )
    assert got["slideNumber"] == 2

    with pytest.raises(IndexError):
        _dispatch_command("presentation_get_slide", {"presentationPath": str(ppt), "slideNumber": 99})

    dup = _dispatch_command(
        "presentation_duplicate_slide",
        {"presentationPath": str(ppt), "sourceSlideNumber": 2, "targetSlideNumber": 3},
    )
    assert dup["newSlideNumber"] == 3

    moved = _dispatch_command(
        "presentation_move_slide",
        {"presentationPath": str(ppt), "fromSlideNumber": 3, "toSlideNumber": 2},
    )
    assert moved["toSlideNumber"] == 2

    got_s1 = _dispatch_command(
        "presentation_get_slide",
        {"presentationPath": str(ppt), "slideNumber": 1, "detailLevel": "standard"},
    )
    target_shape = next(s["shapeName"] for s in got_s1["shapes"] if s["hasTextFrame"])
    updated = _dispatch_command(
        "presentation_update_element",
        {"presentationPath": str(ppt), "slideNumber": 1, "shapeName": target_shape, "text": "Updated Title", "x": 1.2, "y": 1.5, "w": 12.0, "h": 1.4},
    )
    assert updated["ok"] is True

    themed = _dispatch_command(
        "presentation_apply_theme",
        {"presentationPath": str(ppt), "palette": {"id": "corporate-navy"}, "fontName": "Segoe UI", "slideNumbers": [1, 2]},
    )
    assert themed["slidesUpdated"] == [1, 2]

    snap = tmp_path / "manual_backup.pptx"
    bkp = _dispatch_command("presentation_backup", {"presentationPath": str(ppt), "backupPath": str(snap)})
    assert Path(bkp["backupPath"]).is_file()

    deleted = _dispatch_command("presentation_delete_slide", {"presentationPath": str(ppt), "slideNumber": 5})
    assert deleted["deletedSlideNumber"] == 5

    trimmed = _dispatch_command("trim_slides", {"presentationPath": str(ppt), "maxSlides": 3})
    assert trimmed["ok"] is True
    assert _dispatch_command("presentation_open", {"presentationPath": str(ppt)})["slideCount"] == 3

    restored = _dispatch_command("restore_backup", {"presentationPath": str(ppt), "backupPath": str(snap)})
    assert restored["ok"] is True

    exported = _dispatch_command(
        "presentation_export_pptx",
        {"presentationPath": str(ppt), "outputPath": str(tmp_path / "exported.pptx")},
    )
    assert Path(exported["outputPath"]).is_file()

    audited = _dispatch_command("audit_deck", {"presentationPath": str(ppt)})
    assert "overallStatus" in audited
    val = _dispatch_command("presentation_validate", {"presentationPath": str(ppt)})
    assert val["slideCount"] == 5  # Restored snapshot had 5 slides prior to delete/trim

    qa_png = tmp_path / "qa_slide1.png"
    qa_res = _dispatch_command(
        "visual_qa_render",
        {"presentationPath": str(ppt), "slideNumber": 1, "outputPath": str(qa_png), "width": 640, "height": 360, "autoRepair": False},
    )
    assert Path(qa_res["outputPath"]).is_file()

    # CLI file-input entrypoint coverage
    req_json = tmp_path / "cli_req.json"
    req_json.write_text(f'{{"presentationPath": "{str(ppt).replace(chr(92), chr(92)*2)}"}}', encoding="utf-8")
    assert cli_main(["--command", "presentation_open", "--input", str(req_json)]) == 0
    bad_json = tmp_path / "cli_bad.json"
    bad_json.write_text('{"presentationPath": ""}', encoding="utf-8")
    assert cli_main(["--command", "presentation_open", "--input", str(bad_json)]) == 1

    # Multi-format datascience loader coverage (TSV, JSON file, dict, list, inline, error branches)
    tsv_p = tmp_path / "metrics.tsv"
    pd.DataFrame({"x": [1, 2, 3], "y": [2.5, 0.0, -1.5]}).to_csv(tsv_p, sep="\t", index=False)
    tsv_res = load_datascience_input(str(tsv_p), units={"y": "ms"})
    assert tsv_res["meta"]["detectedFormat"] == "tsv"

    json_p = tmp_path / "stats.json"
    json_p.write_text('{"source": "LocalLab", "units": {"val": "%"}, "records": [{"a": 1, "val": 50}, {"a": 2, "val": 0}]}', encoding="utf-8")
    j_res = load_datascience_input(str(json_p))
    assert j_res["meta"]["sourceLabel"] == "stats.json"
    assert len(load_datascience_input([{"m": 1}, {"m": 2}])["df"]) == 2
    assert load_datascience_input('{"data": [{"k": 10}]}')["df"]["k"].tolist() == [10]
    assert load_datascience_input("| a | b |\n| --- | --- |\n| 1 | 2 |\n")["meta"]["detectedFormat"] == "markdown"
    assert len(parse_markdown_table("| k | v |\n| --- | --- |\n| x | null |\n")) == 1

    with pytest.raises(ValueError):
        load_datascience_input(str(tmp_path))
    with pytest.raises(ValueError):
        parse_markdown_table("not a markdown table")
    bad_ext = tmp_path / "notes.unknown"
    bad_ext.write_text("hello", encoding="utf-8")
    with pytest.raises(ValueError):
        load_datascience_input(str(bad_ext))
    assert isinstance(BACKUP_DIR_NAME, str)

