"""Multi-slide Data Science presentation planner bridging structured analytics to 25-layout PPTX pipeline."""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ..pipeline import run_presentation_pipeline
from .analyzer import (
    compute_classification_artifacts,
    compute_correlation_matrix,
    compute_dataset_overview,
    compute_descriptive_statistics,
    compute_missing_values,
    compute_regression_and_scatter,
    compute_time_series,
    format_num,
)
from .charts import (
    plot_correlation_heatmap,
    plot_distribution,
    plot_pr_curve,
    plot_roc_curve,
    plot_scatter_regression,
    plot_time_series,
    plot_training_history,
)
from .loader import load_datascience_input


def generate_datascience_deck(payload: dict[str, Any]) -> dict[str, Any]:
    """Load data read-only, compute verified metrics/charts, plan multi-slide deck, and render PPTX atomically."""
    ppt_path = payload.get("presentationPath")
    if not ppt_path:
        raise ValueError("presentationPath is required.")

    data_source = payload.get("dataSource")
    if data_source is None or (isinstance(data_source, str) and data_source.strip() == ""):
        raise ValueError("dataSource is required.")

    locale = str(payload.get("locale") or "en").lower()
    if locale not in ("en", "vi"):
        locale = "en"

    loaded = load_datascience_input(
        data_source,
        source_format=str(payload.get("sourceFormat") or "auto"),
        sheet_name=payload.get("sheetName", 0),
        locale=locale,
        source_label=payload.get("sourceLabel"),
        units=payload.get("units"),
    )
    df: pd.DataFrame | None = loaded["df"]
    structured: dict[str, Any] = loaded["structured"]
    meta: dict[str, Any] = loaded["meta"]

    palette = payload.get("palette") or {"id": "corporate-navy", "surface": "#F8FAFC", "bg": "#FFFFFF", "ink": "#0F172A", "muted": "#475569", "accent": "#153898", "accentInk": "#FFFFFF", "secondary": "#0284C7"}
    presenter = str(payload.get("presenter") or "").strip()
    source_label = meta.get("sourceLabel") or "Supplied Dataset"
    units: dict[str, str] = meta.get("units") or {}
    analyses_req = payload.get("analyses")  # None means run all valid applicable analyses

    def wants(name: str) -> bool:
        return not analyses_req or name in analyses_req

    chart_dir_obj = Path(payload["chartDir"]) if payload.get("chartDir") else Path(tempfile.mkdtemp(prefix="canva_ds_charts_"))
    chart_dir_obj.mkdir(parents=True, exist_ok=True)

    warnings: list[str] = []
    computed_summary: dict[str, Any] = {
        "sourceLabel": source_label,
        "detectedFormat": meta.get("detectedFormat"),
        "sourceSha256": meta.get("sourceSha256Before"),
        "locale": locale,
        "units": units,
    }
    slides: list[dict[str, Any]] = []

    deck_title = str(payload.get("title") or structured.get("title") or (f"Data Analysis: {source_label}" if locale == "en" else f"Phân tích Dữ liệu: {source_label}"))
    deck_sub = str(payload.get("subtitleContext") or structured.get("subtitle") or (f"Source: {source_label} ({meta.get('detectedFormat')})" if locale == "en" else f"Nguồn dữ liệu: {source_label} ({meta.get('detectedFormat')})"))

    slides.append(
        {
            "layoutType": "cover",
            "title": deck_title,
            "subtitle": deck_sub,
            "presenter": presenter,
            "metaTags": [f"Format: {meta.get('detectedFormat')}", f"Source: {source_label}"],
        }
    )

    # Placeholder TOC inserted later if deck >= 4 content slides
    content_slides: list[dict[str, Any]] = []

    if df is not None and not df.empty:
        overview = compute_dataset_overview(df, meta)
        computed_summary["overview"] = {k: v for k, v in overview.items() if k != "columns"}

        if wants("dataset_overview"):
            content_slides.append(
                {
                    "layoutType": "dataset_overview",
                    "title": "Dataset Overview" if locale == "en" else "Tổng quan tập dữ liệu",
                    "subtitleContext": f"Source: {source_label} | {overview['rowCount']} rows x {overview['columnCount']} columns",
                    "summaryStats": [
                        {"label": "Rows" if locale == "en" else "Số dòng", "value": format_num(overview["rowCount"], locale=locale)},
                        {"label": "Columns" if locale == "en" else "Số cột", "value": format_num(overview["columnCount"], locale=locale)},
                        {"label": "Missing Values" if locale == "en" else "Giá trị thiếu", "value": format_num(overview["totalMissing"], locale=locale), "unit": f"({format_num(overview['missingPct'], decimals=2, locale=locale)}%)"},
                        {"label": "Numeric Features" if locale == "en" else "Biến số", "value": format_num(len(overview["numericColumns"]), locale=locale)},
                    ],
                    "columns": overview["columns"],
                }
            )

        if wants("descriptive_statistics"):
            desc = compute_descriptive_statistics(df, meta)
            if desc["ok"]:
                computed_summary["descriptiveStatsCount"] = len(desc["rows"])
                content_slides.append(
                    {
                        "layoutType": "results_and_discussion",
                        "title": "Descriptive Statistics" if locale == "en" else "Thống kê mô tả",
                        "subtitleContext": desc["formula"],
                        "resultsTable": {
                            "headers": ["Variable", "n", "Missing", "Mean", "SD", "Min", "Median", "Max"],
                            "rows": [r["formattedRow"] for r in desc["rows"]],
                        },
                        "discussionPoints": [
                            {"heading": "Scope & Units", "body": f"Computed across {len(desc['rows'])} numeric column(s) from '{source_label}'. Missing cells excluded pairwise per column."},
                            {"heading": "Locale Formatting", "body": f"Formatted using '{locale}' decimal convention; zeros and negatives preserved verbatim."},
                        ],
                    }
                )
            else:
                warnings.append(desc["warning"])

        if wants("missing_values"):
            mv = compute_missing_values(df)
            top_mv = mv["columns"][:10]
            content_slides.append(
                {
                    "layoutType": "exploratory_data_analysis",
                    "title": "Missing Values Audit" if locale == "en" else "Kiểm tra dữ liệu thiếu",
                    "subtitleContext": f"Total missing cells: {format_num(mv['totalMissingCells'], locale=locale)} across {format_num(mv['totalRows'], locale=locale)} rows",
                    "chartData": {
                        "chartType": "bar",
                        "chartTitle": "Missing Count per Column",
                        "categories": [c["column"] for c in top_mv],
                        "series": [{"name": "Missing Count", "values": [c["missingCount"] for c in top_mv]}],
                    },
                    "findings": [
                        {
                            "title": f"{c['column']}: {c['missingCount']} missing ({format_num(c['missingPct'], decimals=2, locale=locale)}%)",
                            "detail": f"Non-null observations: {format_num(c['nonNullCount'], locale=locale)}",
                            "severity": "warning" if c["missingPct"] >= 10 else ("normal" if c["missingCount"] > 0 else "success"),
                        }
                        for c in top_mv[:4]
                    ],
                }
            )

        if wants("correlation_matrix"):
            corr = compute_correlation_matrix(df)
            if corr["ok"]:
                corr_png = plot_correlation_heatmap(corr["corrDf"], chart_dir_obj / "correlation_heatmap.png", palette)
                computed_summary["correlationColumns"] = corr["columns"]
                content_slides.append(
                    {
                        "layoutType": "image_and_caption",
                        "title": "Pearson Correlation Matrix" if locale == "en" else "Ma trận tương quan Pearson",
                        "imagePath": corr_png,
                        "figureLabel": "Correlation Heatmap",
                        "caption": f"Pairwise Pearson r across {len(corr['columns'])} non-constant numeric columns (complete pairwise observations only; no imputed values).",
                        "source": source_label,
                    }
                )
            else:
                warnings.append(corr["warning"])

        if wants("distribution"):
            num_cols = overview["numericColumns"]
            dist_col = str(payload.get("xColumn") or (num_cols[0] if num_cols else ""))
            if dist_col and dist_col in df.columns:
                vals = df[dist_col].dropna().astype(float).to_numpy()
                if len(vals) >= 3:
                    dist_png = plot_distribution(vals, dist_col, units.get(dist_col, ""), chart_dir_obj / "distribution.png", palette)
                    content_slides.append(
                        {
                            "layoutType": "image_and_caption",
                            "title": f"Distribution: {dist_col}" if locale == "en" else f"Phân phối biến: {dist_col}",
                            "imagePath": dist_png,
                            "figureLabel": f"Histogram ({dist_col})",
                            "caption": f"n={format_num(len(vals), locale=locale)} | Mean={format_num(float(np.mean(vals)), locale=locale)} | Median={format_num(float(np.median(vals)), locale=locale)}" + (f" | Unit: {units[dist_col]}" if units.get(dist_col) else ""),
                            "source": source_label,
                        }
                    )
                else:
                    warnings.append(f"Distribution chart skipped for '{dist_col}': fewer than 3 non-null samples.")
            else:
                warnings.append("Distribution chart skipped: no numeric column available.")

        if wants("regression_analysis") or wants("scatter_plot"):
            reg = compute_regression_and_scatter(df, x_col=payload.get("xColumn"), y_col=payload.get("yColumn"))
            if reg["ok"]:
                reg_png = plot_scatter_regression(reg, units.get(reg["xCol"], ""), units.get(reg["yCol"], ""), chart_dir_obj / "scatter_ols.png", palette)
                computed_summary["regression"] = {k: v for k, v in reg.items() if k not in ("xVals", "yVals", "yHat")}
                p_txt = f"p={format_num(reg['pValue'], decimals=4, locale=locale)}" if reg["pValue"] is not None else "p=N/A"
                content_slides.append(
                    {
                        "layoutType": "image_and_caption",
                        "title": f"OLS Regression & Scatter: {reg['yCol']} ~ {reg['xCol']}",
                        "imagePath": reg_png,
                        "figureLabel": "Linear Regression Fit",
                        "caption": f"Slope={format_num(reg['slope'], decimals=4, locale=locale)}, Intercept={format_num(reg['intercept'], decimals=4, locale=locale)}, R²={format_num(reg['rSquared'], decimals=4, locale=locale)}, RMSE={format_num(reg['rmse'], decimals=4, locale=locale)}, {p_txt} (exact scipy.stats.linregress over n={reg['n']}).",
                        "source": source_label,
                    }
                )
            else:
                warnings.append(reg["warning"])

        # Time Series check (explicit date_col + y_col or detected datetime-like column)
        date_col = payload.get("dateColumn")
        val_col = payload.get("yColumn") or (overview["numericColumns"][0] if overview["numericColumns"] else None)
        if wants("time_series") and date_col and val_col:
            ts = compute_time_series(df, date_col, val_col)
            if ts["ok"]:
                ts_png = plot_time_series(ts, units.get(val_col, ""), chart_dir_obj / "time_series.png", palette)
                pct_str = f" ({format_num(ts['pctChange'], decimals=2, locale=locale)}%)" if ts["pctChange"] is not None else ""
                content_slides.append(
                    {
                        "layoutType": "image_and_caption",
                        "title": f"Time Series Analysis: {val_col}",
                        "imagePath": ts_png,
                        "figureLabel": "Observed & Rolling Mean",
                        "caption": f"Period {ts['startDate']} to {ts['endDate']} (n={ts['n']}). Change = {format_num(ts['absChange'], decimals=2, locale=locale)}{pct_str}. Min={format_num(ts['minValue'], locale=locale)}, Max={format_num(ts['maxValue'], locale=locale)}.",
                        "source": source_label,
                    }
                )
            else:
                warnings.append(ts["warning"])

    # Classification / ROC / PR from explicit DataFrame columns OR structured JSON
    t_col = payload.get("targetColumn")
    p_col = payload.get("predictionColumn")
    s_col = payload.get("scoreColumn")

    y_true_raw = df[t_col].tolist() if (df is not None and t_col and t_col in df.columns) else structured.get("yTrue") or structured.get("y_true")
    y_pred_raw = df[p_col].tolist() if (df is not None and p_col and p_col in df.columns) else structured.get("yPred") or structured.get("y_pred")
    y_score_raw = df[s_col].tolist() if (df is not None and s_col and s_col in df.columns) else structured.get("yScore") or structured.get("y_score")
    explicit_cm = structured.get("confusionMatrix") or structured.get("confusion_matrix")

    if y_true_raw is not None or explicit_cm is not None:
        clf = compute_classification_artifacts(y_true_raw, y_pred_raw, y_score_raw, explicit_cm=explicit_cm)
        warnings.extend(clf["warnings"])
        computed_summary["classification"] = {k: v for k, v in clf.items() if k not in ("rocCurve", "prCurve")}

        if wants("confusion_matrix") and "confusionMatrix" in clf:
            cm = clf["confusionMatrix"]
            rep = clf.get("classificationReport", {})
            content_slides.append(
                {
                    "layoutType": "confusion_matrix",
                    "title": "Confusion Matrix & Classification Metrics" if locale == "en" else "Ma trận nhầm lẫn & Chỉ số phân loại",
                    "subtitleContext": f"Computed directly from {cm['total']} sample(s) in {source_label}",
                    "matrix": {
                        "tp": {"value": cm["tp"], "label": "True Positive (TP)"},
                        "tn": {"value": cm["tn"], "label": "True Negative (TN)"},
                        "fp": {"value": cm["fp"], "label": "False Positive (FP)"},
                        "fn": {"value": cm["fn"], "label": "False Negative (FN)"},
                    },
                    "metrics": [
                        {"label": "Accuracy", "value": format_num(rep.get("accuracy"), decimals=4, locale=locale)},
                        {"label": "Precision", "value": format_num(rep.get("precision"), decimals=4, locale=locale)},
                        {"label": "Recall", "value": format_num(rep.get("recall"), decimals=4, locale=locale)},
                        {"label": "F1-Score", "value": format_num(rep.get("f1Score"), decimals=4, locale=locale)},
                    ],
                }
            )

        if wants("roc_curve") and "rocCurve" in clf:
            roc_png = plot_roc_curve(clf["rocCurve"], chart_dir_obj / "roc_curve.png", palette)
            content_slides.append(
                {
                    "layoutType": "image_and_caption",
                    "title": "ROC Curve Analysis",
                    "imagePath": roc_png,
                    "figureLabel": "ROC-AUC",
                    "caption": f"Area Under ROC Curve = {format_num(clf['rocCurve']['auc'], decimals=4, locale=locale)} computed via trapezoidal rule over n={clf['rocCurve']['n']} continuous probability scores.",
                    "source": source_label,
                }
            )

        if wants("pr_curve") and "prCurve" in clf:
            pr_png = plot_pr_curve(clf["prCurve"], chart_dir_obj / "pr_curve.png", palette)
            content_slides.append(
                {
                    "layoutType": "image_and_caption",
                    "title": "Precision-Recall Curve",
                    "imagePath": pr_png,
                    "figureLabel": "Average Precision",
                    "caption": f"Average Precision (AP) = {format_num(clf['prCurve']['averagePrecision'], decimals=4, locale=locale)} vs positive class baseline prevalence = {format_num(clf['prCurve']['prevalence'], decimals=4, locale=locale)}.",
                    "source": source_label,
                }
            )

    # Structured ML outputs (only when actually supplied — NEVER synthesized!)
    if wants("classification_report") and isinstance(structured.get("classificationReport"), list) and structured["classificationReport"]:
        cr_rows = structured["classificationReport"]
        headers = list(cr_rows[0].keys())
        content_slides.append(
            {
                "layoutType": "results_and_discussion",
                "title": "Classification Report" if locale == "en" else "Báo cáo phân loại chi tiết",
                "resultsTable": {
                    "headers": headers,
                    "rows": [[r.get(h) for h in headers] for r in cr_rows],
                },
                "discussionPoints": [
                    {"heading": "Metric Source", "body": f"Reported directly from supplied evaluation artifact ({source_label})."},
                ],
            }
        )

    if wants("feature_importance") and isinstance(structured.get("features"), list) and structured["features"]:
        content_slides.append(
            {
                "layoutType": "feature_importance",
                "title": "Feature Importance" if locale == "en" else "Mức độ quan trọng của đặc trưng",
                "metricLabel": structured.get("featureMetricLabel", "Importance"),
                "features": structured["features"],
            }
        )

    if wants("model_comparison") and isinstance(structured.get("models"), list) and structured["models"]:
        content_slides.append(
            {
                "layoutType": "model_comparison",
                "title": "Model Benchmark Comparison" if locale == "en" else "So sánh hiệu năng mô hình",
                "primaryMetric": structured.get("primaryMetric"),
                "models": structured["models"],
            }
        )

    if wants("training_history") and isinstance(structured.get("trainingHistory"), dict):
        hist = structured["trainingHistory"]
        if hist.get("trainLoss") or hist.get("trainMetric"):
            th_png = plot_training_history(hist, chart_dir_obj / "training_history.png", palette)
            content_slides.append(
                {
                    "layoutType": "image_and_caption",
                    "title": "Training & Validation History",
                    "imagePath": th_png,
                    "figureLabel": "Learning Curve",
                    "caption": "Observed training/validation trajectories across supplied epochs without smoothing fabrication.",
                    "source": source_label,
                }
            )
        else:
            warnings.append("Training history skipped: no epoch series found.")

    if not content_slides:
        raise ValueError(
            "Unable to build any analytical slides from supplied data. "
            + ("; ".join(warnings) if warnings else "Check data_source format and columns.")
        )

    # Insert Table of Contents when >= 4 content slides exist
    if len(content_slides) >= 4:
        slides.append(
            {
                "layoutType": "table_of_contents",
                "title": "Analysis Agenda" if locale == "en" else "Nội dung phân tích",
                "sections": [{"number": f"{i:02d}", "title": s.get("title", f"Slide {i}")} for i, s in enumerate(content_slides, start=1)],
                "summaryNote": f"Generated deterministically from {source_label}. Any skipped chart due to insufficient inputs is logged cleanly.",
            }
        )

    slides.extend(content_slides)

    # Final conclusion summarizing exact artifacts + warnings
    slides.append(
        {
            "layoutType": "conclusion",
            "title": "Data Integrity & Summary" if locale == "en" else "Tổng kết & Tính toàn vẹn dữ liệu",
            "summary": f"Generated {len(slides) + 1} slides directly from '{source_label}' ({meta.get('detectedFormat')}).",
            "contributions": [
                {"title": "Source Preservation", "detail": f"Read-only input verified (SHA-256: {str(meta.get('sourceSha256Before') or 'inline')[:12]})."},
                {"title": "Exact Computation", "detail": "All statistics, regression, and curves computed from observed rows without synthetic metrics."},
                {"title": "Warnings" if warnings else "Completeness", "detail": warnings[0] if warnings else "All requested analyses completed cleanly."},
            ],
            "implications": f"Locale: {locale} | Units tracked: {', '.join(f'{k}={v}' for k, v in units.items()) or 'None specified'}.",
        }
    )

    max_slides = payload.get("maxSlides")
    if max_slides and int(max_slides) < len(slides):
        slides = slides[: int(max_slides)]

    pipeline_res = run_presentation_pipeline(
        {
            "presentationPath": ppt_path,
            "slides": slides,
            "palette": palette,
            "widthInches": float(payload.get("widthInches", 20.0)),
            "heightInches": float(payload.get("heightInches", 11.25)),
            "backup": bool(payload.get("backup", True)),
        }
    )

    return {
        **pipeline_res,
        "datascience": computed_summary,
        "warnings": warnings,
    }
