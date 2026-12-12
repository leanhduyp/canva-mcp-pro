"""Presentation deck quality auditor (without hardcoded presenter names or rigid thresholds)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pptx


HARD_FACT_RE = re.compile(
    r"\b(\d+(?:\.\d+)?%?|\$\d+|\d+\s*(?:ms|s|mb|gb|kb|tb|x|mẫu|samples|users|rows))\b",
    re.IGNORECASE,
)


def audit_deck(
    presentation_path: str,
    *,
    slop_words: list[str] | None = None,
    expected_presenter: str | None = None,
    require_presenter: bool = False,
    min_body_font_pt: float = 16.0,
    min_dense_font_pt: float = 12.0,
    max_words_per_slide: int = 120,
) -> dict[str, Any]:
    """Audit every slide in a PPTX presentation for typography, AI slop, facts, and optional presenter."""
    target = Path(presentation_path)
    if not target.is_file():
        raise FileNotFoundError(f"Presentation file not found: '{presentation_path}'")

    prs = pptx.Presentation(str(target))
    slop_list = [w.lower() for w in (slop_words or [])]
    expected_clean = (expected_presenter or "").strip()

    slides_out: list[dict[str, Any]] = []

    for idx, slide in enumerate(prs.slides, start=1):
        text_bank: list[str] = []
        small_fonts: list[dict[str, Any]] = []
        min_font = 999.0
        presenter_found: str | None = None
        has_presenter = False
        title_text = f"Slide {idx}"

        for sh in slide.shapes:
            is_table = bool(getattr(sh, "has_table", False))
            texts_in_shape: list[str] = []

            if sh.has_text_frame:
                tf = sh.text_frame
                full_text = tf.text.strip()
                if full_text:
                    texts_in_shape.append(full_text)
                    if sh.name in ("Slide Title", "Cover Title Box") or (
                        title_text == f"Slide {idx}" and sh.top.inches < 2.0 and len(full_text) < 160
                    ):
                        lines = [ln.strip() for ln in full_text.splitlines() if ln.strip()]
                        if lines:
                            title_text = lines[0]

                    if sh.name == "Presenter Badge":
                        presenter_found = full_text
                        has_presenter = not expected_clean or (expected_clean.lower() in full_text.lower())
                    elif expected_clean and expected_clean.lower() in full_text.lower():
                        presenter_found = full_text
                        has_presenter = True

                    is_footnote = sh.top is not None and sh.left is not None and (
                        sh.top.inches > prs.slide_height.inches * 0.88
                    )
                    is_dense = any(
                        tok in (sh.name or "").lower()
                        for tok in ("table", "spec", "grid", "matrix", "quadrant", "chart", "legend")
                    )
                    floor = min_dense_font_pt if (is_table or is_dense) else min_body_font_pt

                    for p in tf.paragraphs:
                        for r in p.runs:
                            rt = r.text.strip()
                            if not rt:
                                continue
                            if r.font and r.font.size:
                                pt = round(float(r.font.size.pt), 1)
                                if pt < min_font:
                                    min_font = pt
                                if pt < floor - 0.5 and not is_footnote:
                                    small_fonts.append(
                                        {
                                            "shapeName": sh.name or "TextBox",
                                            "fontSizePt": pt,
                                            "expectedFloorPt": floor,
                                            "isDenseContext": is_dense,
                                            "textSample": (rt[:60] + "...") if len(rt) > 60 else rt,
                                        }
                                    )

            if is_table:
                for row in sh.table.rows:
                    for cell in row.cells:
                        ct = cell.text.strip()
                        if ct:
                            texts_in_shape.append(ct)

            text_bank.extend(texts_in_shape)

        combined = " ".join(text_bank)
        lower = combined.lower()
        word_count = len(combined.split())
        detected_slop = [w for w in slop_list if w in lower]
        has_hard_fact = bool(HARD_FACT_RE.search(combined))

        score = 100
        issues: list[str] = []
        recs: list[str] = []

        if small_fonts:
            unique_pts = len({v["fontSizePt"] for v in small_fonts})
            score -= min(35, unique_pts * 10)
            issues.append(f"Small font detected ({min_font}pt below floor {min_body_font_pt}pt at {len(small_fonts)} locations).")
            recs.append(f"Increase body font size to >= {min_body_font_pt}pt for readability.")

        if (require_presenter or expected_clean) and not has_presenter:
            score -= 15
            target_label = expected_clean or "configured presenter"
            issues.append(f"Missing expected presenter badge ({target_label}).")
            recs.append(f"Include presenter badge '{target_label}' when required by template.")

        if detected_slop:
            score -= min(25, len(detected_slop) * 10)
            issues.append(f"Generic buzzwords detected: {', '.join(detected_slop)}.")
            recs.append("Replace generic buzzwords with concrete nouns and verifiable metrics.")

        if not has_hard_fact and word_count > 20:
            score -= 10
            issues.append("No quantitative metrics or concrete numbers detected.")
            recs.append("Add supporting figures, counts, percentages, or units where relevant.")

        if word_count > max_words_per_slide:
            score -= 10
            issues.append(f"High word density ({word_count} words > {max_words_per_slide} target).")
            recs.append("Condense prose into concise structured points or split across slides.")

        score = max(0, min(100, score))
        status = "EXCELLENT" if score >= 85 else ("PASSED" if score >= 70 else "NEEDS_IMPROVEMENT")

        slides_out.append(
            {
                "slideNumber": idx,
                "title": title_text[:80],
                "hasPresenterBadge": has_presenter,
                "presenterFound": presenter_found,
                "minFontSizePt": min_font if min_font != 999.0 else min_body_font_pt,
                "smallFontViolations": small_fonts[:5],
                "slopDetected": detected_slop,
                "hasHardFact": has_hard_fact,
                "wordCount": word_count,
                "score": score,
                "status": status,
                "issues": issues,
                "recommendations": recs,
            }
        )

    total = len(slides_out)
    avg_score = round(sum(s["score"] for s in slides_out) / total) if total else 0
    small_font_slides = [s["slideNumber"] for s in slides_out if s["smallFontViolations"]]
    slop_slides = [s["slideNumber"] for s in slides_out if s["slopDetected"]]
    missing_presenter = [s["slideNumber"] for s in slides_out if not s["hasPresenterBadge"]] if (require_presenter or expected_clean) else []
    lacking_facts = [s["slideNumber"] for s in slides_out if not s["hasHardFact"] and s["wordCount"] > 20]
    compliant = sum(1 for s in slides_out if s["score"] >= 80)

    actions: list[str] = []
    if small_font_slides:
        actions.append(f"Increase font sizes on slides [{', '.join(map(str, small_font_slides))}].")
    if missing_presenter:
        actions.append(f"Add expected presenter metadata on slides [{', '.join(map(str, missing_presenter))}].")
    if slop_slides:
        actions.append(f"Remove buzzwords on slides [{', '.join(map(str, slop_slides))}].")

    return {
        "presentationPath": str(target),
        "totalSlides": total,
        "deckScore": avg_score,
        "overallStatus": "EXCELLENT" if avg_score >= 85 else ("PASSED" if avg_score >= 70 else "NEEDS_IMPROVEMENT"),
        "statistics": {
            "compliantSlides": compliant,
            "slidesWithSmallFont": small_font_slides,
            "slidesWithSlop": slop_slides,
            "slidesMissingPresenter": missing_presenter,
            "slidesLackingHardFacts": lacking_facts,
        },
        "slides": slides_out,
        "executiveSummary": [
            f"Scanned {total} slide(s).",
            f"Overall Deck Taste Score: {avg_score}/100.",
            f"Compliant slides (>=80): {compliant}/{total}.",
        ],
        "prioritizedActionPlan": actions,
    }
