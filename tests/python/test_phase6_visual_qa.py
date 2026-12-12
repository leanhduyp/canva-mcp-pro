"""Phase 6 tests: 10-check Visual QA Loop, 3-round auto-repair, and multi-slide contact sheets."""

from __future__ import annotations

from pathlib import Path
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt

from canva_mcp_engine.core.io_utils import atomic_save_pptx, open_or_create_presentation
from canva_mcp_engine.pipeline import run_presentation_pipeline
from canva_mcp_engine.render.renderer import render_all_slides
from canva_mcp_engine.render.visual_qa import (
    render_and_verify_with_feedback,
    run_slide_visual_qa,
)


def test_10_check_visual_qa_and_3_round_auto_repair(tmp_path: Path):
    ppt_path = tmp_path / "broken_visual.pptx"
    prs = open_or_create_presentation(str(ppt_path), width_inches=20.0, height_inches=11.25)
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    # White background shape
    bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(20.0), Inches(11.25))
    bg.name = "Native Canvas Background"
    bg.fill.solid()
    bg.fill.fore_color.rgb = RGBColor(255, 255, 255)
    bg.line.fill.background()

    # Flawed shape 1: Out-of-bounds + missing font + low contrast + oversized text
    tb1 = slide.shapes.add_textbox(Inches(18.6), Inches(1.0), Inches(3.2), Inches(1.4))
    tb1.name = "Defective_Box_1"
    p1 = tb1.text_frame.paragraphs[0]
    r1 = p1.add_run()
    r1.text = "This text overflows its compact box and has bad contrast and missing font."
    r1.font.name = "MissingFakeFont_XYZ"
    r1.font.size = Pt(34)
    r1.font.color.rgb = RGBColor(235, 235, 240)  # Near-white on white!

    # Flawed shape 2 & 3: Direct overlap
    box_a = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), Inches(2.0), Inches(5.0), Inches(2.0))
    box_a.name = "BoxA"
    box_a.fill.solid()
    box_a.fill.fore_color.rgb = RGBColor(241, 245, 249)
    box_a.text_frame.paragraphs[0].text = "Box Alpha"

    box_b = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(2.5), Inches(2.5), Inches(5.0), Inches(2.0))
    box_b.name = "BoxB"
    box_b.fill.solid()
    box_b.fill.fore_color.rgb = RGBColor(226, 232, 240)
    box_b.text_frame.paragraphs[0].text = "Box Beta"

    atomic_save_pptx(prs, str(ppt_path), backup=False)

    png_out = tmp_path / "repaired_slide1.png"
    res = render_and_verify_with_feedback(
        str(ppt_path),
        1,
        str(png_out),
        width=1280,
        height=720,
        auto_repair=True,
        max_rounds=3,
    )

    assert png_out.is_file()
    assert res["roundsExecuted"] >= 2
    assert res["roundsExecuted"] <= 3
    # Round 1 must have detected issues before repair
    assert res["history"][0]["issueCount"] >= 3
    assert "repairs" in res["history"][0]

    # Final QA must pass all 10 checks cleanly after repair loop
    qa = res["qaReport"]
    assert qa["pass"] is True, f"Remaining issues after 3 rounds: {qa['issues']}"
    for check_key in (
        "fileExists",
        "validImage",
        "dimensions",
        "blankSlide",
        "textOverflow",
        "shapeOverlap",
        "outOfBounds",
        "contrast",
        "missingFont",
        "qualityReport",
    ):
        assert check_key in qa["checks"]
        assert qa["checks"][check_key]["pass"] is True

    with Image.open(png_out) as im:
        assert im.size == (1280, 720)


def test_blank_slide_detection_flags_empty_png(tmp_path: Path):
    ppt_path = tmp_path / "empty_slide.pptx"
    prs = open_or_create_presentation(str(ppt_path))
    prs.slides.add_slide(prs.slide_layouts[6])
    atomic_save_pptx(prs, str(ppt_path), backup=False)

    blank_png = tmp_path / "blank.png"
    Image.new("RGB", (1280, 720), (255, 255, 255)).save(blank_png, format="PNG")
    qa = run_slide_visual_qa(str(ppt_path), 1, str(blank_png), expected_width=1280, expected_height=720)
    assert qa["checks"]["blankSlide"]["isBlank"] is True
    assert qa["pass"] is False


def test_render_all_slides_pdf_and_contact_sheet(tmp_path: Path):
    ppt_path = tmp_path / "mini_deck.pptx"
    run_presentation_pipeline(
        {
            "presentationPath": str(ppt_path),
            "slides": [
                {"layoutType": "cover", "title": "Visual Render Deck", "subtitle": "Slide 1"},
                {
                    "layoutType": "kpi_dashboard",
                    "title": "Render Metrics",
                    "kpiMetrics": [{"label": "Zero Failures", "value": 0, "status": "success"}, {"label": "Slides", "value": 2}],
                },
            ],
        }
    )

    out_dir = tmp_path / "renders"
    cs_path = tmp_path / "contact_sheet.png"
    pdf_path = tmp_path / "mini_deck.pdf"
    res = render_all_slides(
        str(ppt_path),
        str(out_dir),
        width=960,
        height=540,
        pdf_output_path=str(pdf_path),
        contact_sheet_path=str(cs_path),
    )
    assert res["ok"] is True
    assert res["slideCount"] == 2
    assert len(res["pngPaths"]) == 2
    assert pdf_path.is_file()
    assert cs_path.is_file()
