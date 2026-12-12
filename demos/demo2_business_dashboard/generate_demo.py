"""Phase 13 Demo 2: Business Performance Dashboard (10 slides).

IMPORTANT NOTICE:
  All business KPIs, ARR figures, and team names in this demonstration are
  EXPLICITLY SYNTHETIC DEMO DATA created solely to showcase layout capabilities
  (including preserving exact 0, negative deltas, and N/A missing metrics).
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "python"))

from canva_mcp_engine.pipeline import run_presentation_pipeline  # noqa: E402
from canva_mcp_engine.presentation_ops import op_presentation_validate  # noqa: E402
from canva_mcp_engine.render.renderer import render_all_slides  # noqa: E402
from canva_mcp_engine.render.visual_qa import run_slide_visual_qa  # noqa: E402

DEMO_DIR = Path(__file__).resolve().parent
PALETTE = {
    "id": "emerald-executive",
    "surface": "#F8FAF9",
    "bg": "#FFFFFF",
    "ink": "#0F172A",
    "muted": "#475569",
    "accent": "#047857",
    "accentInk": "#FFFFFF",
    "secondary": "#0284C7",
}

SYNTHETIC_INPUT = {
    "provenance": "SYNTHETIC_DEMO_DATA — Mock SaaS B2B Operations Telemetry (For Demonstration Only)",
    "period": "FY2026 Q1–Q4 (Synthetic)",
    "headlineKpis": [
        {"label": "SYNTHETIC ARR", "value": "$2.48M", "subtext": "+18% YoY mock baseline", "status": "success"},
        {"label": "SEV-1 OUTAGES", "value": 0, "subtext": "Preserved exact integer zero", "status": "success"},
        {"label": "CHURN DELTA", "value": "-4.1%", "subtext": "Preserved negative reduction", "status": "normal"},
        {"label": "SOC AUDIT SCORE", "value": "N/A", "subtext": "Pending external assessor sign-off", "status": "warning"},
    ],
    "quarterlySeries": {
        "quarters": ["Q1 (Syn)", "Q2 (Syn)", "Q3 (Syn)", "Q4 (Syn)"],
        "netArrThousands": [510, 585, 645, 740],
        "p1Incidents": [2, 1, 0, 0],
    },
    "tierComparison": [
        {"badge": "Starter Tier", "paramVal": "$49/mo", "valScore": "62% NRR", "struct": "Self-serve", "desc": "Automated onboarding"},
        {"badge": "Growth Tier", "isHero": True, "paramVal": "$299/mo", "valScore": "114% NRR", "struct": "Guided SLA", "desc": "Highest expansion share"},
        {"badge": "Enterprise", "paramVal": "Custom", "valScore": "121% NRR", "struct": "Dedicated", "desc": "SSO & compliance pack"},
    ],
}


def main() -> None:
    input_json = DEMO_DIR / "input_data.json"
    input_json.write_text(json.dumps(SYNTHETIC_INPUT, indent=2, ensure_ascii=False), encoding="utf-8")

    input_csv = DEMO_DIR / "input_data.csv"
    with input_csv.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["label", "value", "subtext", "status", "provenance"])
        for row in SYNTHETIC_INPUT["headlineKpis"]:
            w.writerow([row["label"], row["value"], row["subtext"], row["status"], "SYNTHETIC_DEMO"])

    qs = SYNTHETIC_INPUT["quarterlySeries"]
    slides = [
        {
            "layoutType": "cover",
            "title": "Business Performance Dashboard",
            "subtitle": "[SYNTHETIC DEMO DATA] FY2026 Quarterly Operations & Revenue Review",
            "metaTags": ["SYNTHETIC DEMO DATA", "10 Verified Slides", "Zero & Null Safe"],
        },
        {
            "layoutType": "table_of_contents",
            "title": "Executive Briefing Agenda",
            "sections": [
                {"number": "01", "title": "Headline KPIs (0, Negative & N/A Preservation)", "duration": "Slide 3"},
                {"number": "02", "title": "Quarterly Trajectory & Plan Tiers", "duration": "Slides 4-5"},
                {"number": "03", "title": "Operations Architecture & Roadmap", "duration": "Slides 6-7"},
                {"number": "04", "title": "SWOT Matrix, Delivery Leads & Takeaways", "duration": "Slides 8-10"},
            ],
            "summaryNote": "All figures on slides 3-10 represent explicitly labeled mock demonstration data.",
        },
        {
            "layoutType": "kpi_dashboard",
            "title": "Synthetic Headline KPIs (Zero & Missing-Safe)",
            "subtitleContext": "[SYNTHETIC DEMO DATA] Illustrates preservation of 0, -4.1%, and N/A",
            "kpiMetrics": SYNTHETIC_INPUT["headlineKpis"],
            "diagnosticBoxes": [
                {
                    "title": "Data Integrity Verification",
                    "body": "SEV-1 OUTAGES=0 renders verbatim as '0' and unverified audit score stays 'N/A' rather than defaulting to 100.0%.",
                    "type": "insight",
                },
                {
                    "title": "Synthetic Provenance Notice",
                    "body": "Figures sourced from demos/demo2_business_dashboard/input_data.json strictly as layout demo data.",
                    "type": "warning",
                },
            ],
        },
        {
            "layoutType": "native_chart",
            "title": "[SYNTHETIC] Quarterly Net ARR & P1 Incident Count",
            "subtitleContext": "Native editable OOXML chart (P1 incidents drop cleanly to exact 0 in Q3–Q4)",
            "chartType": "column",
            "categories": qs["quarters"],
            "series": [
                {"name": "Net ARR ($K, Synthetic)", "values": qs["netArrThousands"]},
                {"name": "P1 Incidents (Exact Count)", "values": qs["p1Incidents"]},
            ],
            "bottomTakeaway": "Both series remain editable inside PowerPoint/LibreOffice via embedded XML chart workbook.",
        },
        {
            "layoutType": "card_comparison",
            "title": "[SYNTHETIC] Customer Segment Tier Comparison",
            "subtitleContext": "Simulated segment economics highlighting Growth tier expansion efficiency",
            "columns": SYNTHETIC_INPUT["tierComparison"],
            "bottomTakeaway": "Growth tier demonstrates best net dollar retention balance across simulated cohorts.",
        },
        {
            "layoutType": "split_architecture",
            "title": "[SYNTHETIC] Operational Bottlenecks vs Automation Initiatives",
            "leftPanel": {
                "header": "Observed Bottlenecks (Mock)",
                "points": [
                    {"title": "Manual Invoice QA", "desc": "Average 2.4 days cycle delay at quarter end."},
                    {"title": "Spreadsheet Silos", "desc": "CSV exports needed manual reformatting."},
                ],
            },
            "rightPanel": {
                "header": "Automated Remedies (Mock)",
                "points": [
                    {"title": "Schema Validation", "desc": "Flag missing cells before report generation."},
                    {"title": "Single-Open Export", "desc": "Deterministic PDF/PNG board package."},
                ],
            },
            "bottomBanner": {"prefix": "Scope Note", "content": "Simulated SaaS process flow demonstrating two-column structural contrast."},
        },
        {
            "layoutType": "process_timeline",
            "title": "[SYNTHETIC] Quarterly Rollout Roadmap",
            "steps": [
                {"stepNumber": "Q1", "label": "Baseline Audit", "description": "Catalog CSV metric schemas"},
                {"stepNumber": "Q2", "label": "Billing Sync", "description": "Automate invoice reconciliation"},
                {"stepNumber": "Q3", "label": "Self-Serve Portal", "description": "Zero Sev-1 release target", "isHero": True},
                {"stepNumber": "Q4", "label": "Enterprise Readiness", "description": "Complete external audit prep"},
            ],
        },
        {
            "layoutType": "swot_matrix",
            "title": "[SYNTHETIC] Strategic SWOT Assessment",
            "strengths": ["High simulated Growth NRR (114%)", "Zero critical outages in Q3–Q4 demo logs"],
            "weaknesses": ["Pending external audit score (N/A)", "High onboarding effort on Starter accounts"],
            "opportunities": ["Automated board reporting pipeline", "Growth-to-Enterprise upgrade path"],
            "threats": ["Support volume spikes during migrations", "Procurement cycle extensions in Q4"],
            "bottomTakeaway": "Focus engineering automation on Enterprise onboarding before Q4 renewals.",
        },
        {
            "layoutType": "team_grid",
            "title": "[SYNTHETIC] Cross-Functional Demo Roles",
            "subtitleContext": "Placeholder functional roles for demonstration layout verification only",
            "members": [
                {"name": "Demo Role A", "role": "VP Product (Synthetic)", "bio": "Owns Growth tier retention roadmap"},
                {"name": "Demo Role B", "role": "Platform Lead (Synthetic)", "bio": "Maintains 0-outage SLO target"},
                {"name": "Demo Role C", "role": "RevOps Analyst (Synthetic)", "bio": "Audits billing & CSV provenance"},
            ],
        },
        {
            "layoutType": "conclusion",
            "title": "Action Items & Synthetic Data Disclosure",
            "summary": "Review demonstrates 10 distinct executive layouts handling 0, negative percentages, and N/A cleanly.",
            "contributions": [
                {"title": "Zero & Negative Safe", "detail": "0 outages and -4.1% churn preserved without fallback errors."},
                {"title": "Native Charts", "detail": "Embedded quarterly chart stays 100% editable in PowerPoint."},
                {"title": "Transparent Labeling", "detail": "Every slide marks synthetic status clearly with no fake attribution."},
            ],
            "implications": "Ready as a template pattern when wired to verified production BI exports.",
            "futureWork": "Replace input_data.json with audited warehouse extracts prior to executive distribution.",
        },
    ]

    assert len(slides) == 10
    pptx_path = DEMO_DIR / "demo2_business_dashboard.pptx"
    pipe_res = run_presentation_pipeline({"presentationPath": str(pptx_path), "palette": PALETTE, "slides": slides})

    png_dir = DEMO_DIR / "pngs"
    pdf_path = DEMO_DIR / "demo2_business_dashboard.pdf"
    cs_path = DEMO_DIR / "contact_sheet.png"
    render_res = render_all_slides(
        str(pptx_path),
        str(png_dir),
        width=1280,
        height=720,
        pdf_output_path=str(pdf_path),
        contact_sheet_path=str(cs_path),
        contact_cols=5,
    )

    val_res = op_presentation_validate({"presentationPath": str(pptx_path)})
    per_slide_qa = [
        {
            "slideNumber": idx,
            **run_slide_visual_qa(str(pptx_path), idx, png_p, expected_width=1280, expected_height=720),
        }
        for idx, png_p in enumerate(render_res["pngPaths"], start=1)
    ]
    report = {
        "demo": "demo2_business_dashboard",
        "slideCount": len(slides),
        "datasetProvenance": SYNTHETIC_INPUT["provenance"],
        "pipelineResult": {"ok": pipe_res["ok"], "plannedSlideCount": pipe_res["plannedSlideCount"], "sha256": pipe_res["sha256"]},
        "deckAudit": val_res,
        "visualQaSummary": {
            "totalSlides": len(per_slide_qa),
            "passedSlides": sum(1 for s in per_slide_qa if s["pass"]),
            "failedSlides": [s["slideNumber"] for s in per_slide_qa if not s["pass"]],
        },
        "perSlideVisualQa": per_slide_qa,
    }
    (DEMO_DIR / "validation_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"demo": 2, "slides": len(slides), "passedVisualQa": report["visualQaSummary"]["passedSlides"], "pptx": str(pptx_path)}))


if __name__ == "__main__":
    main()
