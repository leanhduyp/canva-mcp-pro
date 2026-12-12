"""Phase 5 tests: Multi-format Data Science ingestion, exact math, anti-fabrication, and multi-slide decks."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from pptx import Presentation

from canva_mcp_engine.datascience.analyzer import (
    compute_classification_artifacts,
    compute_correlation_matrix,
    compute_regression_and_scatter,
    compute_time_series,
    format_num,
)
from canva_mcp_engine.datascience.deck_planner import generate_datascience_deck
from canva_mcp_engine.datascience.loader import load_datascience_input, sha256_file_bytes


def test_multiformat_loaders_and_readonly_integrity(tmp_path: Path):
    base_df = pd.DataFrame(
        {
            "sample_id": [1, 2, 3, 4],
            "score": [0.0, 12.5, -3.5, 42.0],
            "note": ["a, b", "ok", "neg", "high"],
        }
    )

    csv_p = tmp_path / "data.csv"
    base_df.to_csv(csv_p, index=False)
    xlsx_p = tmp_path / "data.xlsx"
    base_df.to_excel(xlsx_p, index=False)
    pq_p = tmp_path / "data.parquet"
    base_df.to_parquet(pq_p, index=False)
    md_p = tmp_path / "table.md"
    md_p.write_text(
        "| metric | value | delta |\n| :--- | ---: | ---: |\n| Throughput | 120 | 0 |\n| Errors | 0 | -2.5 |\n",
        encoding="utf-8",
    )

    for p in (csv_p, xlsx_p, pq_p, md_p):
        sha_before = sha256_file_bytes(p)
        loaded = load_datascience_input(str(p))
        assert loaded["df"] is not None
        assert len(loaded["df"]) >= 2
        assert sha256_file_bytes(p) == sha_before

    # Vietnamese decimal formatting & parsing
    vi_csv = "chi_so,gia_tri\nDoanh thu,\"1.234,56\"\nLoi nhuan,\"-12,5\"\nTon kho,\"0\"\n"
    vi_loaded = load_datascience_input(vi_csv, source_format="csv", locale="vi")
    assert vi_loaded["df"]["gia_tri"].tolist() == [1234.56, -12.5, 0.0]
    assert format_num(1234.56, decimals=2, locale="vi") == "1.234,56"
    assert format_num(0, locale="vi") == "0"
    assert format_num(-3.5, decimals=1, locale="vi") == "-3,5"


def test_anti_fabrication_guards_on_insufficient_or_constant_data():
    # 1. Refuses to fabricate ROC/PR when continuous y_score is absent (only hard labels supplied)
    clf_no_score = compute_classification_artifacts(
        y_true_raw=[0, 0, 1, 1, 1, 0],
        y_pred_raw=[0, 1, 1, 1, 0, 0],
        y_score_raw=None,
    )
    assert "rocCurve" not in clf_no_score
    assert "prCurve" not in clf_no_score
    assert clf_no_score["confusionMatrix"]["total"] == 6
    assert any("ROC" in w for w in clf_no_score["warnings"])

    # 2. Refuses hard binary labels passed as y_score to impersonate continuous ROC
    clf_binary_score = compute_classification_artifacts(
        y_true_raw=[0, 0, 1, 1, 1, 0],
        y_score_raw=[0, 1, 1, 1, 0, 0],
    )
    assert "rocCurve" not in clf_binary_score
    assert any("continuous probability" in w for w in clf_binary_score["warnings"])

    # 3. Single constant column refuses correlation/regression instead of fabricating NaN/fake p-value
    tiny_df = pd.DataFrame({"x": [5.0, 5.0, 5.0], "y": [1.0, 2.0, 3.0]})
    assert compute_correlation_matrix(tiny_df)["ok"] is False
    reg_res = compute_regression_and_scatter(tiny_df, "x", "y")
    assert reg_res["ok"] is False
    assert "pValue" not in reg_res


def test_full_datascience_multislide_deck_generation(tmp_path: Path):
    rng = np.random.default_rng(42)
    n = 48
    x1 = rng.normal(50, 10, size=n)
    x2 = x1 * 1.4 + rng.normal(0, 3, size=n)
    y_prob = 1.0 / (1.0 + np.exp(-0.25 * (x1 - 50)))
    y_true = (rng.uniform(0, 1, size=n) < y_prob).astype(int)
    y_pred = (y_prob >= 0.5).astype(int)

    dates = pd.date_range("2025-01-01", periods=n, freq="W").strftime("%Y-%m-%d").tolist()
    df_records = [
        {
            "date": dates[i],
            "feature_x1": round(float(x1[i]), 3),
            "feature_x2": round(float(x2[i]), 3),
            "target": int(y_true[i]),
            "pred": int(y_pred[i]),
            "score": round(float(y_prob[i]), 4),
        }
        for i in range(n)
    ]
    # Inject 3 explicit missing values in feature_x2 to verify missing count tracking
    df_records[0]["feature_x2"] = None
    df_records[5]["feature_x2"] = None
    df_records[12]["feature_x2"] = None

    bundle = {
        "source": "Controlled Synthetic Test Bench v1",
        "units": {"feature_x1": "mg/dL", "feature_x2": "U/L"},
        "records": df_records,
        "models": [
            {"name": "Dummy Baseline", "metrics": {"Accuracy": 0.52, "AUC": 0.50}},
            {"name": "Logistic Regression", "metrics": {"Accuracy": 0.85, "AUC": 0.91}, "highlight": True},
        ],
        "features": [
            {"name": "feature_x1", "importance": 0.68, "note": "Primary monotonic predictor"},
            {"name": "feature_x2", "importance": 0.32, "note": "Correlated secondary predictor"},
        ],
        "classificationReport": [
            {"Class": "0", "Precision": 0.84, "Recall": 0.88, "F1": 0.86, "Support": 25},
            {"Class": "1", "Precision": 0.86, "Recall": 0.82, "F1": 0.84, "Support": 23},
        ],
        "trainingHistory": {
            "epochs": [1, 2, 3, 4, 5],
            "trainLoss": [0.68, 0.51, 0.40, 0.34, 0.30],
            "valLoss": [0.69, 0.53, 0.43, 0.37, 0.35],
        },
    }

    json_p = tmp_path / "ds_bundle.json"
    json_p.write_text(json.dumps(bundle), encoding="utf-8")
    out_pptx = tmp_path / "ds_report.pptx"
    chart_dir = tmp_path / "charts"

    res = generate_datascience_deck(
        {
            "dataSource": str(json_p),
            "presentationPath": str(out_pptx),
            "targetColumn": "target",
            "predictionColumn": "pred",
            "scoreColumn": "score",
            "dateColumn": "date",
            "xColumn": "feature_x1",
            "yColumn": "feature_x2",
            "primaryMetric": "AUC",
            "chartDir": str(chart_dir),
            "locale": "en",
        }
    )

    assert res["ok"] is True
    assert res["plannedSlideCount"] >= 14
    assert out_pptx.is_file()
    assert res["datascience"]["overview"]["totalMissing"] == 3
    assert res["datascience"]["regression"]["rSquared"] > 0.70
    assert (chart_dir / "roc_curve.png").is_file()
    assert (chart_dir / "pr_curve.png").is_file()
    assert (chart_dir / "correlation_heatmap.png").is_file()
    assert (chart_dir / "scatter_ols.png").is_file()
    assert (chart_dir / "training_history.png").is_file()
    assert (chart_dir / "time_series.png").is_file()

    prs = Presentation(str(out_pptx))
    assert len(prs.slides) == res["plannedSlideCount"]
    ts_res = compute_time_series(pd.DataFrame(df_records), "date", "feature_x1")
    assert ts_res["ok"] is True and ts_res["n"] == n
