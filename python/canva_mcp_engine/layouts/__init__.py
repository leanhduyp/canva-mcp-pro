"""Unified registry for all 25 geometrically distinct slide layout builders."""

from __future__ import annotations

from .extended_layouts import EXTENDED_LAYOUT_BUILDERS
from .phase1_layouts import LAYOUT_BUILDERS as PHASE1_LAYOUT_BUILDERS

CANONICAL_25_LAYOUTS = (
    "cover",
    "table_of_contents",
    "section_divider",
    "kpi_dashboard",
    "card_comparison",
    "split_architecture",
    "process_timeline",
    "swot_matrix",
    "team_grid",
    "native_chart",
    "confusion_matrix",
    "pipeline_flow",
    "problem_statement",
    "research_methodology",
    "dataset_overview",
    "exploratory_data_analysis",
    "model_comparison",
    "feature_importance",
    "results_and_discussion",
    "conclusion",
    "references",
    "image_and_caption",
    "full_width_image",
    "quote",
    "technical_architecture",
)

ALL_LAYOUT_BUILDERS = {
    **PHASE1_LAYOUT_BUILDERS,
    "ml_pipeline": PHASE1_LAYOUT_BUILDERS["pipeline_flow"],
    **EXTENDED_LAYOUT_BUILDERS,
}

__all__ = [
    "ALL_LAYOUT_BUILDERS",
    "CANONICAL_25_LAYOUTS",
    "PHASE1_LAYOUT_BUILDERS",
    "EXTENDED_LAYOUT_BUILDERS",
]
