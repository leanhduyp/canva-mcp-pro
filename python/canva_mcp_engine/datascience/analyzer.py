"""Deterministic mathematical & statistical computations with zero fabricated values or metrics."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.metrics import (
    auc,
    average_precision_score,
    precision_recall_curve,
    roc_curve,
)


def format_num(val: Any, *, decimals: int = 3, locale: str = "en") -> str:
    """Format numbers with exact zero/negative preservation and optional Vietnamese comma decimals."""
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return "N/A"
    if isinstance(val, bool):
        return "true" if val else "false"
    if isinstance(val, (int, np.integer)):
        s = f"{int(val):,}"
        return s.replace(",", ".") if locale == "vi" else s
    if isinstance(val, (float, np.floating)):
        if val == 0:
            return "0"
        if float(val).is_integer() and abs(float(val)) < 1e12:
            s = f"{int(val):,}"
            return s.replace(",", ".") if locale == "vi" else s
        formatted = f"{float(val):,.{decimals}f}"
        if "." in formatted:
            formatted = formatted.rstrip("0").rstrip(".")
        if locale == "vi":
            # Swap thousand ',' -> '.', decimal '.' -> ','
            formatted = formatted.replace(",", "\u0000").replace(".", ",").replace("\u0000", ".")
        return formatted
    return str(val)


def compute_dataset_overview(df: pd.DataFrame, meta: dict[str, Any]) -> dict[str, Any]:
    rows, cols = df.shape
    total_cells = int(rows * cols)
    total_missing = int(df.isna().sum().sum())
    missing_pct = round((total_missing / total_cells) * 100.0, 2) if total_cells > 0 else 0.0
    units: dict[str, str] = meta.get("units") or {}

    col_rows: list[dict[str, Any]] = []
    for c in df.columns:
        ser = df[c]
        non_null = int(ser.notna().sum())
        n_miss = int(ser.isna().sum())
        if pd.api.types.is_numeric_dtype(ser) and non_null > 0:
            summary = f"min={format_num(ser.min(), decimals=2, locale=meta.get('locale', 'en'))}, max={format_num(ser.max(), decimals=2, locale=meta.get('locale', 'en'))}"
        else:
            n_uniq = int(ser.nunique(dropna=True))
            summary = f"{n_uniq} unique value(s)"
        col_rows.append(
            {
                "name": str(c),
                "dtype": str(ser.dtype),
                "nonNull": non_null,
                "missing": n_miss,
                "summary": summary,
                "unit": units.get(str(c), ""),
            }
        )

    return {
        "rowCount": int(rows),
        "columnCount": int(cols),
        "totalCells": total_cells,
        "totalMissing": total_missing,
        "missingPct": missing_pct,
        "numericColumns": [str(c) for c in df.select_dtypes(include=[np.number]).columns],
        "categoricalColumns": [str(c) for c in df.select_dtypes(exclude=[np.number]).columns],
        "columns": col_rows,
    }


def compute_descriptive_statistics(df: pd.DataFrame, meta: dict[str, Any]) -> dict[str, Any]:
    num_df = df.select_dtypes(include=[np.number])
    units: dict[str, str] = meta.get("units") or {}
    locale = meta.get("locale", "en")
    if num_df.empty:
        return {"ok": False, "warning": "No numeric columns available for descriptive statistics.", "rows": []}

    rows: list[dict[str, Any]] = []
    for col in num_df.columns:
        valid = num_df[col].dropna().astype(float)
        n = int(len(valid))
        miss = int(num_df[col].isna().sum())
        if n == 0:
            rows.append(
                {
                    "column": str(col),
                    "unit": units.get(str(col), ""),
                    "count": 0,
                    "missing": miss,
                    "mean": None,
                    "std": None,
                    "min": None,
                    "median": None,
                    "max": None,
                }
            )
            continue
        mean_v = float(valid.mean())
        std_v = float(valid.std(ddof=1)) if n >= 2 else None
        q25 = float(valid.quantile(0.25))
        med = float(valid.median())
        q75 = float(valid.quantile(0.75))
        rows.append(
            {
                "column": str(col),
                "unit": units.get(str(col), ""),
                "count": n,
                "missing": miss,
                "mean": mean_v,
                "std": std_v,
                "min": float(valid.min()),
                "q25": q25,
                "median": med,
                "q75": q75,
                "max": float(valid.max()),
                "formattedRow": [
                    str(col) + (f" ({units[str(col)]})" if units.get(str(col)) else ""),
                    n,
                    miss,
                    format_num(mean_v, decimals=2, locale=locale),
                    format_num(std_v, decimals=2, locale=locale),
                    format_num(float(valid.min()), decimals=2, locale=locale),
                    format_num(med, decimals=2, locale=locale),
                    format_num(float(valid.max()), decimals=2, locale=locale),
                ],
            }
        )
    return {"ok": True, "formula": "Sample mean = sum(x)/n; Sample SD uses Bessel correction (n-1).", "rows": rows}


def compute_missing_values(df: pd.DataFrame) -> dict[str, Any]:
    total_rows = int(len(df))
    items: list[dict[str, Any]] = []
    for col in df.columns:
        miss = int(df[col].isna().sum())
        pct = round((miss / total_rows) * 100.0, 2) if total_rows > 0 else 0.0
        items.append({"column": str(col), "missingCount": miss, "missingPct": pct, "nonNullCount": total_rows - miss})
    items.sort(key=lambda r: r["missingCount"], reverse=True)
    return {
        "ok": True,
        "totalRows": total_rows,
        "totalMissingCells": sum(r["missingCount"] for r in items),
        "columns": items,
    }


def compute_correlation_matrix(df: pd.DataFrame) -> dict[str, Any]:
    num_df = df.select_dtypes(include=[np.number]).dropna(axis=1, how="all")
    # Drop constant columns (std == 0) so Pearson division is never NaN/undefined
    valid_cols = [c for c in num_df.columns if num_df[c].dropna().nunique() > 1 and len(num_df[c].dropna()) >= 3]
    if len(valid_cols) < 2:
        return {
            "ok": False,
            "warning": "Insufficient non-constant numeric columns (need >= 2 columns with >= 3 samples each) for correlation matrix.",
        }
    corr = num_df[valid_cols].corr(method="pearson")
    return {
        "ok": True,
        "method": "Pearson r",
        "columns": [str(c) for c in corr.columns],
        "matrix": corr.round(4).to_dict(),
        "corrDf": corr,
    }


def compute_regression_and_scatter(
    df: pd.DataFrame,
    x_col: str | None = None,
    y_col: str | None = None,
) -> dict[str, Any]:
    num_cols = list(df.select_dtypes(include=[np.number]).columns)
    if x_col is None or y_col is None:
        if len(num_cols) >= 2 and x_col is None and y_col is None:
            x_col, y_col = str(num_cols[0]), str(num_cols[1])
        else:
            return {"ok": False, "warning": "Regression/scatter requires two numeric columns (x_column, y_column)."}

    if x_col not in df.columns or y_col not in df.columns:
        return {"ok": False, "warning": f"Specified columns '{x_col}', '{y_col}' not found in dataset."}

    paired = df[[x_col, y_col]].dropna()
    if len(paired) < 3 or paired[x_col].nunique() < 2:
        return {
            "ok": False,
            "warning": f"Insufficient distinct paired observations between '{x_col}' and '{y_col}' (need n >= 3 with non-zero X variance).",
        }

    x_vals = paired[x_col].astype(float).to_numpy()
    y_vals = paired[y_col].astype(float).to_numpy()
    res = stats.linregress(x_vals, y_vals)
    y_hat = res.slope * x_vals + res.intercept
    rmse = float(np.sqrt(np.mean((y_vals - y_hat) ** 2)))
    r2 = float(res.rvalue ** 2)

    return {
        "ok": True,
        "xCol": str(x_col),
        "yCol": str(y_col),
        "n": int(len(paired)),
        "slope": float(res.slope),
        "intercept": float(res.intercept),
        "rValue": float(res.rvalue),
        "rSquared": r2,
        "rmse": rmse,
        "pValue": float(res.pvalue) if not math.isnan(res.pvalue) else None,
        "stdErr": float(res.stderr) if not math.isnan(res.stderr) else None,
        "xVals": x_vals,
        "yVals": y_vals,
        "yHat": y_hat,
    }


def compute_classification_artifacts(
    y_true_raw: Any,
    y_pred_raw: Any = None,
    y_score_raw: Any = None,
    explicit_cm: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute exact classification metrics, confusion matrix, ROC, and PR strictly from valid data."""
    out: dict[str, Any] = {"warnings": []}

    # 1. Confusion Matrix
    if explicit_cm and all(k in explicit_cm for k in ("tp", "tn", "fp", "fn")):
        tp = int(explicit_cm["tp"]["value"] if isinstance(explicit_cm["tp"], dict) else explicit_cm["tp"])
        tn = int(explicit_cm["tn"]["value"] if isinstance(explicit_cm["tn"], dict) else explicit_cm["tn"])
        fp = int(explicit_cm["fp"]["value"] if isinstance(explicit_cm["fp"], dict) else explicit_cm["fp"])
        fn = int(explicit_cm["fn"]["value"] if isinstance(explicit_cm["fn"], dict) else explicit_cm["fn"])
        out["confusionMatrix"] = {"tp": tp, "tn": tn, "fp": fp, "fn": fn, "total": tp + tn + fp + fn}
    elif y_true_raw is not None and y_pred_raw is not None:
        yt = np.asarray(y_true_raw)
        yp = np.asarray(y_pred_raw)
        if len(yt) == len(yp) and len(yt) > 0:
            classes = sorted(set(yt.tolist()) | set(yp.tolist()))
            if len(classes) == 2:
                neg, pos = classes[0], classes[1]
                tp = int(np.sum((yt == pos) & (yp == pos)))
                tn = int(np.sum((yt == neg) & (yp == neg)))
                fp = int(np.sum((yt == neg) & (yp == pos)))
                fn = int(np.sum((yt == pos) & (yp == neg)))
                out["confusionMatrix"] = {"tp": tp, "tn": tn, "fp": fp, "fn": fn, "total": tp + tn + fp + fn, "positiveLabel": str(pos)}
            else:
                out["warnings"].append(f"2x2 binary Confusion Matrix requires exactly 2 classes (found {len(classes)}).")

    if "confusionMatrix" in out:
        cm = out["confusionMatrix"]
        tp, tn, fp, fn = cm["tp"], cm["tn"], cm["fp"], cm["fn"]
        tot = cm["total"]
        acc = (tp + tn) / tot if tot > 0 else None
        prec = tp / (tp + fp) if (tp + fp) > 0 else None
        rec = tp / (tp + fn) if (tp + fn) > 0 else None
        spec = tn / (tn + fp) if (tn + fp) > 0 else None
        f1 = (2 * prec * rec / (prec + rec)) if (prec is not None and rec is not None and (prec + rec) > 0) else None
        out["classificationReport"] = {
            "totalSamples": tot,
            "accuracy": round(acc, 4) if acc is not None else None,
            "precision": round(prec, 4) if prec is not None else None,
            "recall": round(rec, 4) if rec is not None else None,
            "specificity": round(spec, 4) if spec is not None else None,
            "f1Score": round(f1, 4) if f1 is not None else None,
        }

    # 2. ROC & Precision-Recall ONLY if continuous y_score and binary y_true are both present
    if y_true_raw is not None and y_score_raw is not None:
        yt_arr = np.asarray(y_true_raw)
        ys_arr = np.asarray(y_score_raw, dtype=float)
        mask = ~np.isnan(ys_arr)
        yt_arr = yt_arr[mask]
        ys_arr = ys_arr[mask]
        uniq_y = np.unique(yt_arr)
        uniq_scores = np.unique(ys_arr)
        if len(uniq_y) != 2:
            out["warnings"].append(f"Cannot compute ROC/PR curve: y_true must have exactly 2 classes (found {len(uniq_y)}).")
        elif len(ys_arr) < 4 or len(uniq_scores) <= 2 and set(uniq_scores.tolist()).issubset({0.0, 1.0}):
            out["warnings"].append(
                "INSUFFICIENT_DATA: ROC and Precision-Recall curves require continuous probability scores (y_score), not hard binary predictions."
            )
        else:
            pos_label = uniq_y[1]
            y_bin = (yt_arr == pos_label).astype(int)
            fpr, tpr, _ = roc_curve(y_bin, ys_arr)
            roc_auc = float(auc(fpr, tpr))
            prec_arr, rec_arr, _ = precision_recall_curve(y_bin, ys_arr)
            ap = float(average_precision_score(y_bin, ys_arr))
            prevalence = float(np.mean(y_bin))
            out["rocCurve"] = {
                "fpr": fpr.tolist(),
                "tpr": tpr.tolist(),
                "auc": round(roc_auc, 4),
                "n": int(len(y_bin)),
            }
            out["prCurve"] = {
                "precision": prec_arr.tolist(),
                "recall": rec_arr.tolist(),
                "averagePrecision": round(ap, 4),
                "prevalence": round(prevalence, 4),
                "n": int(len(y_bin)),
            }
    elif y_true_raw is not None:
        out["warnings"].append("Skipped ROC/PR curve: continuous score column (y_score) not supplied.")

    return out


def compute_time_series(
    df: pd.DataFrame,
    date_col: str,
    val_col: str,
) -> dict[str, Any]:
    if date_col not in df.columns or val_col not in df.columns:
        return {"ok": False, "warning": f"Columns '{date_col}' or '{val_col}' not found for time series analysis."}
    sub = df[[date_col, val_col]].dropna().copy()
    sub["_dt"] = pd.to_datetime(sub[date_col], errors="coerce")
    sub[val_col] = pd.to_numeric(sub[val_col], errors="coerce")
    sub = sub.dropna(subset=["_dt", val_col]).sort_values("_dt")
    if len(sub) < 3:
        return {"ok": False, "warning": "Insufficient valid datetime/numeric pairs (< 3) for time series analysis."}

    vals = sub[val_col].astype(float).to_numpy()
    win = min(5, max(2, len(vals) // 4))
    rolling = sub[val_col].astype(float).rolling(window=win, min_periods=1).mean().to_numpy()
    first_v, last_v = float(vals[0]), float(vals[-1])
    abs_change = last_v - first_v
    pct_change = ((abs_change / first_v) * 100.0) if first_v != 0 else None

    return {
        "ok": True,
        "dateCol": str(date_col),
        "valCol": str(val_col),
        "n": int(len(sub)),
        "dates": [d.strftime("%Y-%m-%d") for d in sub["_dt"]],
        "values": vals.tolist(),
        "rollingWindow": int(win),
        "rollingMean": rolling.tolist(),
        "startDate": sub["_dt"].iloc[0].strftime("%Y-%m-%d"),
        "endDate": sub["_dt"].iloc[-1].strftime("%Y-%m-%d"),
        "minValue": float(np.min(vals)),
        "maxValue": float(np.max(vals)),
        "absChange": round(abs_change, 4),
        "pctChange": round(pct_change, 2) if pct_change is not None else None,
    }
