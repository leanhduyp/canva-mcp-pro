"""Phase 3 tests: 25 distinct geometric layouts, Geometry Engine, 8-stage pipeline, and all 14 declarative ops."""

from __future__ import annotations

from pathlib import Path
from PIL import Image
from pptx import Presentation

from canva_mcp_engine.core.geometry import (
    LayoutRectTracker,
    Rect,
    fit_font_size,
    grid_columns,
    grid_matrix,
    grid_rows,
    plan_paginated_chunks,
)
from canva_mcp_engine.declarative.ops import (
    SUPPORTED_DECLARATIVE_ACTIONS,
    execute_declarative_operations,
)
from canva_mcp_engine.layouts import ALL_LAYOUT_BUILDERS, CANONICAL_25_LAYOUTS
from canva_mcp_engine.pipeline import run_presentation_pipeline


def _make_sample_png(path: Path, color: tuple[int, int, int] = (21, 56, 152)) -> str:
    img = Image.new("RGB", (640, 360), color)
    img.save(path, format="PNG")
    return str(path)


def test_geometry_engine_primitives_and_validators():
    canvas = Rect(0.5, 0.5, 19.0, 10.0, label="canvas")
    cols = grid_columns(canvas, 3, gap_x=0.5, ratios=[1.0, 2.0, 1.0])
    assert len(cols) == 3
    assert round(cols[1].w, 2) == round(cols[0].w * 2.0, 2)

    rows = grid_rows(canvas, 2, gap_y=0.4)
    assert len(rows) == 2
    assert rows[1].y > rows[0].bottom

    mat = grid_matrix(canvas, cols=2, rows=2, gap_x=0.4, gap_y=0.4)
    assert len(mat) == 2 and len(mat[0]) == 2

    # Long text must dynamically size below 24pt to fit inside a compact card without forcing 24pt overflow
    long_text = "Đánh giá mô hình phân loại trên tập dữ liệu kiểm thử gồm nhiều biến số liên tục và rời rạc."
    fitted = fit_font_size(long_text, width_in=4.0, height_in=1.2, base_pt=24.0, min_pt=9.5)
    assert 9.5 <= fitted < 24.0

    # Collision, OOB, and alignment detection
    tracker = LayoutRectTracker(20.0, 11.25)
    tracker.add(Rect(1.0, 1.0, 4.0, 2.0, label="A"))
    tracker.add(Rect(3.0, 1.5, 4.0, 2.0, label="B_collides"))
    tracker.add(Rect(18.5, 10.0, 3.0, 2.0, label="C_oob"))
    tracker.add(Rect(1.03, 5.0, 4.0, 2.0, label="D_misaligned"))
    rep = tracker.validate()
    assert rep.ok is False
    assert len(rep.collisions) >= 1
    assert len(rep.out_of_bounds) >= 1
    assert any(w["shapeB"] == "D_misaligned" for w in rep.alignment_warnings)


def test_all_25_layouts_pipeline_build_and_validate(tmp_path: Path):
    sample_png = _make_sample_png(tmp_path / "figure.png")
    out_pptx = tmp_path / "all_25_layouts.pptx"

    slides_spec = [
        {"layoutType": "cover", "title": "Báo cáo Khoa học Dữ liệu", "subtitle": "Kiểm thử 25 bố cục hình học"},
        {
            "layoutType": "table_of_contents",
            "title": "Nội dung trình bày",
            "sections": [
                {"number": "01", "title": "Đặt vấn đề", "duration": "3m"},
                {"number": "02", "title": "Dữ liệu & EDA", "duration": "5m"},
                {"number": "03", "title": "Mô hình & Kết quả", "duration": "7m"},
            ],
            "summaryNote": "25 bố cục chuẩn hóa, đối tượng PowerPoint native có thể chỉnh sửa trực tiếp.",
        },
        {"layoutType": "section_divider", "sectionNumber": "02", "title": "Phương pháp nghiên cứu", "subtitle": "Thiết kế thí nghiệm & chuẩn hóa"},
        {
            "layoutType": "kpi_dashboard",
            "title": "Chỉ số tổng quan",
            "kpiMetrics": [
                {"label": "Samples", "value": 1240, "status": "normal"},
                {"label": "Zero Error Cases", "value": 0, "status": "success"},
                {"label": "ROC-AUC", "value": 0.912, "status": "success"},
            ],
        },
        {
            "layoutType": "card_comparison",
            "title": "So sánh cấu hình",
            "columns": [
                {"badge": "Baseline", "valScore": 0.78, "struct": "Linear"},
                {"badge": "Ensemble", "isHero": True, "valScore": 0.91, "struct": "Gradient Boosted"},
            ],
        },
        {
            "layoutType": "split_architecture",
            "title": "Phân tách xử lý",
            "leftPanel": {"header": "Tiền xử lý", "points": [{"title": "Chuẩn hóa", "desc": "Median imputation"}]},
            "rightPanel": {"header": "Suy luận", "points": [{"title": "Xuất PPTX", "desc": "Native OOXML"}]},
        },
        {
            "layoutType": "process_timeline",
            "title": "Lộ trình thực hiện",
            "steps": [
                {"stepNumber": 1, "label": "Thu thập", "description": "Đọc CSV/Parquet"},
                {"stepNumber": 2, "label": "Kiểm định", "description": "Kiểm tra phân phối", "isHero": True},
                {"stepNumber": 3, "label": "Tổng hợp", "description": "Sinh slide tự động"},
            ],
        },
        {
            "layoutType": "swot_matrix",
            "title": "Phân tích SWOT",
            "strengths": ["Native charts"],
            "weaknesses": ["Cần LibreOffice cho PNG"],
            "opportunities": ["Tích hợp CI/CD"],
            "threats": ["Giới hạn API bên thứ ba"],
        },
        {
            "layoutType": "team_grid",
            "title": "Nhóm phát triển",
            "members": [
                {"name": "Nguyễn An", "role": "ML Engineer", "bio": "Feature engineering"},
                {"name": "Trần Bình", "role": "Design Lead", "bio": "Geometry & Typography"},
            ],
        },
        {
            "layoutType": "native_chart",
            "title": "Xu hướng theo kỳ",
            "chartType": "line",
            "categories": ["Q1", "Q2", "Q3", "Q4"],
            "series": [{"name": "Throughput", "values": [12, 0, 18, 25]}],
        },
        {
            "layoutType": "confusion_matrix",
            "title": "Ma trận nhầm lẫn",
            "matrix": {
                "tp": {"value": 88, "label": "TP"},
                "tn": {"value": 92, "label": "TN"},
                "fp": {"value": 0, "label": "FP"},
                "fn": {"value": 12, "label": "FN"},
            },
        },
        {
            "layoutType": "pipeline_flow",
            "title": "Quy trình ML Pipeline",
            "steps": [
                {"stepNumber": "01", "title": "Ingest", "desc": "Load CSV"},
                {"stepNumber": "02", "title": "Train", "desc": "Cross-val", "isHero": True},
                {"stepNumber": "03", "title": "Eval", "desc": "Holdout score"},
            ],
        },
        {
            "layoutType": "problem_statement",
            "title": "Bài toán & Khoảng trống",
            "gapStatement": "Các công cụ cũ xuất ảnh raster mờ và không bảo toàn số 0.",
            "evidencePillars": [
                {"label": "Độ chính xác", "value": "0 -> 100% Bug", "detail": "Falsy coercion phá hỏng giá trị 0"},
                {"label": "Chỉnh sửa", "value": "0 Editable", "detail": "Ảnh raster không sửa được text"},
                {"label": "Kiểm thử", "value": "Real Asserts", "detail": "Cần kiểm chứng trên OOXML thực"},
            ],
            "researchObjective": "Xây dựng rendering engine tạo PowerPoint native chính xác và kiểm tra hình học.",
        },
        {
            "layoutType": "research_methodology",
            "title": "Phương pháp thực nghiệm",
            "stages": [
                {"step": "1", "title": "Phân tích", "detail": "Đọc schema & đơn vị"},
                {"step": "2", "title": "Lập kế hoạch", "detail": "Phân trang theo chiều cao"},
                {"step": "3", "title": "Kiểm định", "detail": "Xác minh đối tượng"},
            ],
            "parameters": [
                {"name": "Cross-Validation", "value": "5-fold stratified", "unit": "folds"},
                {"name": "Random Seed", "value": 42, "unit": "int"},
            ],
            "criteria": ["Không suy diễn chỉ số thiếu", "Giữ nguyên đơn vị đo gốc"],
        },
        {
            "layoutType": "dataset_overview",
            "title": "Tổng quan tập dữ liệu",
            "summaryStats": [
                {"label": "Rows", "value": 1500, "unit": "records"},
                {"label": "Columns", "value": 4, "unit": "features"},
                {"label": "Missing Count", "value": 0, "unit": "cells"},
            ],
            "columns": [
                {"name": "age", "dtype": "float64", "nonNull": 1500, "summary": "mean=41.2", "unit": "years"},
                {"name": "score", "dtype": "int64", "nonNull": 1500, "summary": "min=0, max=100", "unit": "pts"},
            ],
        },
        {
            "layoutType": "exploratory_data_analysis",
            "title": "Phân tích khám phá (EDA)",
            "chartData": {
                "chartType": "column",
                "chartTitle": "Phân bố theo nhóm",
                "categories": ["Nhóm A", "Nhóm B", "Nhóm C"],
                "series": [{"name": "Count", "values": [45, 80, 0]}],
            },
            "findings": [
                {"title": "Cân bằng lớp", "detail": "Nhóm B chiếm tỷ trọng cao nhất.", "severity": "normal"},
                {"title": "Không có giá trị âm", "detail": "Min quan sát = 0.", "severity": "success"},
            ],
        },
        {
            "layoutType": "model_comparison",
            "title": "So sánh mô hình học máy",
            "primaryMetric": "Accuracy",
            "models": [
                {"name": "Logistic Regression", "metrics": {"Accuracy": 0.84, "AUC": 0.89}},
                {"name": "Random Forest", "metrics": {"Accuracy": 0.91, "AUC": 0.95}, "highlight": True},
            ],
            "bottomTakeaway": "Random Forest vượt trội hơn 7 điểm phần trăm trên tập validation.",
        },
        {
            "layoutType": "feature_importance",
            "title": "Độ quan trọng đặc trưng",
            "metricLabel": "Permutation Importance",
            "features": [
                {"name": "glucose_level", "importance": 0.42, "note": "Biến đóng góp lớn nhất"},
                {"name": "bmi", "importance": 0.28, "note": "Tác động tuyến tính"},
                {"name": "age", "importance": 0.0, "note": "Đóng góp bằng 0 trên mô hình thử nghiệm"},
            ],
        },
        {
            "layoutType": "results_and_discussion",
            "title": "Kết quả & Thảo luận",
            "headlineResult": {"metricLabel": "Macro F1", "value": 0.894, "summary": "Đạt trên tập kiểm thử độc lập."},
            "resultsTable": {
                "headers": ["Split", "Samples", "Accuracy"],
                "rows": [["Train", 1200, 0.94], ["Test", 300, 0.90]],
            },
            "discussionPoints": [
                {"heading": "Ý nghĩa", "body": "Độ nhạy ổn định ở ngưỡng phân loại 0.5."},
                {"heading": "Hạn chế", "body": "Cỡ mẫu nhỏ ở nhóm tuổi trên 80."},
            ],
        },
        {
            "layoutType": "conclusion",
            "title": "Kết luận & Hướng phát triển",
            "summary": "Hệ thống mới loại bỏ hoàn toàn lỗi làm sai dữ liệu và tạo PPTX native.",
            "contributions": [
                {"title": "Chính xác", "detail": "Bảo toàn 0, số âm, null."},
                {"title": "Hình học", "detail": "25 bố cục tách biệt."},
                {"title": "Kiểm chứng", "detail": "Audit trực tiếp trên file kết quả."},
            ],
            "implications": "Sẵn sàng cho quy trình báo cáo tự động.",
            "futureWork": "Mở rộng kiểm thử với tập dữ liệu thời gian thực.",
        },
        {
            "layoutType": "references",
            "title": "Tài liệu tham khảo",
            "references": [
                {"id": "1", "citation": "Pedregosa et al., Scikit-learn: Machine Learning in Python", "year": "2011"},
                {"id": "2", "citation": "Model Context Protocol Specification 2026-07-28", "doi": "modelcontextprotocol.io"},
            ],
        },
        {
            "layoutType": "image_and_caption",
            "title": "Minh họa kết quả trực quan",
            "imagePath": sample_png,
            "figureLabel": "Hình 1",
            "caption": "Ảnh PNG mẫu kiểm tra bảo toàn tỷ lệ khung hình khi nhúng vào slide.",
            "source": "Local synthetic fixture",
            "imagePosition": "left",
        },
        {
            "layoutType": "full_width_image",
            "title": "Biểu đồ toàn trang",
            "imagePath": sample_png,
            "caption": "Trình bày media toàn khung hình với thanh chú thích tối giản.",
            "source": "Engine Fixture",
        },
        {
            "layoutType": "quote",
            "quote": "Trực quan hóa tốt không bao giờ tự bịa thêm số liệu mà dữ liệu gốc không có.",
            "author": "Nguyên tắc Khoa học Dữ liệu",
            "affiliation": "Phiên bản v4.0",
        },
        {
            "layoutType": "technical_architecture",
            "title": "Kiến trúc hệ thống Canva MCP Pro",
            "layers": [
                {"name": "MCP Interface", "nodes": ["Stdio Transport", "Zod Schemas", "Auth Guard"]},
                {"name": "Planning Engine", "nodes": ["Data Validator", "Layout Planner", "Geometry Engine"]},
                {"name": "Native Renderer", "nodes": ["python-pptx", "LibreOffice Headless", "Atomic I/O"]},
            ],
            "specs": [
                {"label": "Layouts", "value": "25 distinct geometries"},
                {"label": "Format", "value": "Editable OOXML (.pptx)"},
            ],
        },
    ]

    assert {s["layoutType"] for s in slides_spec} == set(CANONICAL_25_LAYOUTS)

    res = run_presentation_pipeline({"presentationPath": str(out_pptx), "slides": slides_spec})
    assert res["ok"] is True
    assert res["plannedSlideCount"] == 25
    assert out_pptx.is_file()

    # Check every single layout returned valid geometry report
    for slide_meta in res["slides"]:
        assert slide_meta["geometry"]["ok"] is True, f"Geometry failed on {slide_meta['layout']}: {slide_meta['geometry']}"

    # Re-open PPTX and assert real native PowerPoint objects exist
    prs = Presentation(str(out_pptx))
    assert len(prs.slides) == 25
    # Verify native charts on slides 10, 16, 17, 18 (0-based idx 9, 15, 16, 17)
    for idx in (9, 15, 16, 17):
        assert any(sh.has_chart for sh in prs.slides[idx].shapes), f"Slide {idx + 1} missing native chart"
    # Verify native tables on slides 14, 15, 17, 19 (0-based idx 13, 14, 16, 18)
    for idx in (13, 14, 16, 18):
        assert any(sh.has_table for sh in prs.slides[idx].shapes), f"Slide {idx + 1} missing native table"
    # Verify embedded pictures on slides 22, 23 (0-based idx 21, 22)
    for idx in (21, 22):
        assert any(sh.shape_type == 13 for sh in prs.slides[idx].shapes), f"Slide {idx + 1} missing embedded picture"
    # Verify connectors on slide 25 (technical_architecture)
    assert any("cxnSp" in sh._element.tag for sh in prs.slides[24].shapes)


def test_content_aware_pagination_and_16_9_scaling(tmp_path: Path):
    chunks = plan_paginated_chunks([f"Citation number {i} for machine learning study." for i in range(18)], avail_width_in=17.0, avail_height_in=4.0, max_items_per_slide=8)
    assert len(chunks) >= 2

    out_16_9 = tmp_path / "compact_16_9.pptx"
    many_refs = [f"Author {i}. Benchmark Study on Tabular Evaluation ({2020 + (i % 5)})." for i in range(18)]
    res = run_presentation_pipeline(
        {
            "presentationPath": str(out_16_9),
            "widthInches": 13.333,
            "heightInches": 7.5,
            "slides": [
                {"layoutType": "references", "title": "References", "references": many_refs},
            ],
        }
    )
    # 18 references split across 2 slides cleanly
    assert res["plannedSlideCount"] == 2
    prs = Presentation(str(out_16_9))
    assert len(prs.slides) == 2
    assert round(prs.slide_width.inches, 2) == 13.33


def test_all_14_declarative_operations(tmp_path: Path):
    sample_png = _make_sample_png(tmp_path / "decl.png")
    pptx_path = tmp_path / "declarative_14.pptx"

    ops = [
        {"action": "set_palette", "params": {"accent": "#0F766E", "surface": "#F0FDFA"}},
        {"action": "set_font", "params": {"fontFamily": "Calibri"}},
        {"action": "add_textbox", "params": {"name": "TitleBox", "text": "Original Title", "x": 1.0, "y": 0.5, "w": 8.0, "h": 1.0}},
        {"action": "add_shape", "params": {"name": "NodeA", "shapeType": "rounded_rectangle", "x": 1.0, "y": 2.0, "w": 3.0, "h": 1.5, "text": "Box A"}},
        {"action": "add_shape", "params": {"name": "ToDelete", "shapeType": "rectangle", "x": 15.0, "y": 0.5, "w": 2.0, "h": 1.0}},
        {"action": "add_card", "params": {"name": "InfoCard", "title": "Card Header", "body": "Card Details", "x": 5.0, "y": 2.0, "w": 4.0, "h": 2.0}},
        {"action": "add_metric", "params": {"name": "ZeroMetric", "label": "DEFECTS", "value": 0, "x": 1.0, "y": 4.2, "w": 3.5, "h": 2.2}},
        {"action": "add_chart", "params": {"name": "MiniChart", "chartType": "column", "categories": ["A", "B"], "series": [{"name": "Val", "values": [10, 0]}], "x": 10.0, "y": 1.5, "w": 8.0, "h": 4.0}},
        {"action": "add_table", "params": {"name": "SpecTable", "headers": ["Col", "Val"], "rows": [["R1", 0], ["R2", -5]], "x": 10.0, "y": 6.0, "w": 8.0, "h": 3.0}},
        {"action": "add_image", "params": {"name": "LogoImg", "imagePath": sample_png, "x": 1.0, "y": 7.0, "w": 3.0, "h": 1.7}},
        {"action": "add_connector", "params": {"name": "LinkAB", "x1": 4.0, "y1": 2.75, "x2": 5.0, "y2": 2.75}},
        {"action": "move_element", "params": {"shapeName": "NodeA", "x": 1.25, "y": 2.2}},
        {"action": "resize_element", "params": {"shapeName": "NodeA", "w": 3.4, "h": 1.7}},
        {"action": "update_text", "params": {"shapeName": "TitleBox", "text": "Updated Declarative Title"}},
        {"action": "delete_element", "params": {"shapeName": "ToDelete"}},
    ]
    assert {op["action"] for op in ops} == set(SUPPORTED_DECLARATIVE_ACTIONS)

    res = execute_declarative_operations(
        {"presentationPath": str(pptx_path), "slideNumber": 1, "operations": ops}
    )
    assert res["ok"] is True
    assert res["operationsAppliedCount"] == len(ops)

    prs = Presentation(str(pptx_path))
    slide = prs.slides[0]
    names = {sh.name for sh in slide.shapes}
    assert "ToDelete" not in names
    assert {"TitleBox", "NodeA", "InfoCard", "ZeroMetric", "MiniChart", "SpecTable", "LogoImg", "LinkAB"}.issubset(names)

    by_name = {sh.name: sh for sh in slide.shapes}
    assert by_name["TitleBox"].text_frame.text == "Updated Declarative Title"
    assert round(by_name["NodeA"].left.inches, 2) == 1.25
    assert round(by_name["NodeA"].width.inches, 2) == 3.40
    assert by_name["MiniChart"].has_chart is True
    assert by_name["SpecTable"].has_table is True
    assert by_name["SpecTable"].table.cell(1, 1).text == "0"
    assert "0" in by_name["ZeroMetric"].text_frame.text
