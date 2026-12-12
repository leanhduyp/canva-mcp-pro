"""High-DPI accessible Matplotlib scientific plot generators (Agg backend, non-interactive)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from ..core.typography import resolve_font_name


_MPL_RESOLVED_FONT: str | None = None


def _get_mpl_font() -> str:
    global _MPL_RESOLVED_FONT
    if _MPL_RESOLVED_FONT is not None:
        return _MPL_RESOLVED_FONT
    from matplotlib import font_manager

    mpl_names = {f.name for f in font_manager.fontManager.ttflist}
    preferred = resolve_font_name(None, role="body")
    for cand in (preferred, "DejaVu Sans", "Segoe UI", "Calibri", "Arial", "Liberation Sans"):
        if cand in mpl_names:
            _MPL_RESOLVED_FONT = cand
            return cand
    _MPL_RESOLVED_FONT = "DejaVu Sans"
    return _MPL_RESOLVED_FONT


def _setup_axes(fig, ax, surface_hex: str, ink_hex: str, muted_hex: str, title: str, xlabel: str = "", ylabel: str = "") -> None:
    font_name = _get_mpl_font()
    plt.rcParams["font.family"] = [font_name, "DejaVu Sans"]
    fig.patch.set_facecolor(surface_hex)
    ax.set_facecolor("#FFFFFF" if surface_hex.lower().startswith("#f") else surface_hex)
    ax.set_title(title, fontsize=13, fontweight="bold", color=ink_hex, pad=10)
    if xlabel:
        ax.set_xlabel(xlabel, fontsize=11, color=ink_hex)
    if ylabel:
        ax.set_ylabel(ylabel, fontsize=11, color=ink_hex)
    ax.tick_params(colors=ink_hex, labelsize=9.5)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("bottom", "left"):
        ax.spines[spine].set_color(muted_hex)
    ax.grid(True, linestyle="--", alpha=0.25, color=muted_hex)


def plot_correlation_heatmap(corr_df: pd.DataFrame, out_path: str | Path, palette: dict[str, Any]) -> str:
    surface = palette.get("surface", "#FFFFFF")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")

    cols = list(corr_df.columns)
    vals = corr_df.to_numpy(dtype=float)
    n = len(cols)
    fig, ax = plt.subplots(figsize=(max(5.5, 0.85 * n + 2.0), max(4.2, 0.65 * n + 1.5)), dpi=200)
    fig.patch.set_facecolor(surface)
    im = ax.imshow(vals, cmap="coolwarm", vmin=-1.0, vmax=1.0)
    ax.set_xticks(range(n))
    ax.set_yticks(range(n))
    ax.set_xticklabels(cols, rotation=30, ha="right", fontsize=9.5, color=ink)
    ax.set_yticklabels(cols, fontsize=9.5, color=ink)
    ax.set_title("Pearson Correlation Matrix (r)", fontsize=13, fontweight="bold", color=ink, pad=12)

    for i in range(n):
        for j in range(n):
            v = vals[i, j]
            txt_col = "#FFFFFF" if abs(v) > 0.55 else "#0F172A"
            ax.text(j, i, f"{v:.2f}", ha="center", va="center", color=txt_col, fontsize=8.5, fontweight="bold")

    cbar = fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    cbar.ax.tick_params(labelsize=8.5, colors=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_distribution(
    values: np.ndarray,
    col_name: str,
    unit: str,
    out_path: str | Path,
    palette: dict[str, Any],
) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    accent = palette.get("accent", "#153898")
    sec = palette.get("secondary", "#0284C7")

    fig, ax = plt.subplots(figsize=(7.2, 4.4), dpi=200)
    bins = min(30, max(6, int(np.sqrt(len(values)))))
    ax.hist(values, bins=bins, color=accent, alpha=0.80, edgecolor="#FFFFFF", linewidth=0.8)
    mean_v = float(np.mean(values))
    med_v = float(np.median(values))
    ax.axvline(mean_v, color="#DC2626", linestyle="-", linewidth=2.0, label=f"Mean = {mean_v:.3g}")
    ax.axvline(med_v, color=sec, linestyle="--", linewidth=2.0, label=f"Median = {med_v:.3g}")

    xlabel = f"{col_name} ({unit})" if unit else col_name
    _setup_axes(fig, ax, surface, ink, muted, f"Distribution: {col_name} (n={len(values)})", xlabel=xlabel, ylabel="Frequency")
    ax.legend(frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_scatter_regression(
    reg: dict[str, Any],
    x_unit: str,
    y_unit: str,
    out_path: str | Path,
    palette: dict[str, Any],
) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    accent = palette.get("accent", "#153898")

    x_vals = reg["xVals"]
    y_vals = reg["yVals"]
    order = np.argsort(x_vals)

    fig, ax = plt.subplots(figsize=(7.2, 4.4), dpi=200)
    ax.scatter(x_vals, y_vals, color=accent, alpha=0.72, edgecolors="#FFFFFF", s=38, label="Observations")
    ax.plot(x_vals[order], reg["yHat"][order], color="#DC2626", linewidth=2.2, label=f"OLS Fit (R²={reg['rSquared']:.3f})")
    xl = f"{reg['xCol']} ({x_unit})" if x_unit else reg["xCol"]
    yl = f"{reg['yCol']} ({y_unit})" if y_unit else reg["yCol"]
    _setup_axes(fig, ax, surface, ink, muted, f"OLS Regression: {reg['yCol']} vs {reg['xCol']}", xlabel=xl, ylabel=yl)
    ax.legend(frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_roc_curve(roc: dict[str, Any], out_path: str | Path, palette: dict[str, Any]) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    accent = palette.get("accent", "#153898")

    fig, ax = plt.subplots(figsize=(6.4, 4.8), dpi=200)
    ax.plot(roc["fpr"], roc["tpr"], color=accent, linewidth=2.4, label=f"ROC Curve (AUC = {roc['auc']:.4f})")
    ax.plot([0, 1], [0, 1], color=muted, linestyle="--", linewidth=1.4, label="Random Baseline (AUC = 0.50)")
    _setup_axes(fig, ax, surface, ink, muted, f"Receiver Operating Characteristic (n={roc['n']})", xlabel="False Positive Rate", ylabel="True Positive Rate")
    ax.set_xlim(-0.02, 1.02)
    ax.set_ylim(-0.02, 1.02)
    ax.legend(loc="lower right", frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_pr_curve(pr: dict[str, Any], out_path: str | Path, palette: dict[str, Any]) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    sec = palette.get("secondary", "#0284C7")

    fig, ax = plt.subplots(figsize=(6.4, 4.8), dpi=200)
    ax.plot(pr["recall"], pr["precision"], color=sec, linewidth=2.4, label=f"PR Curve (AP = {pr['averagePrecision']:.4f})")
    if pr.get("prevalence") is not None:
        ax.axhline(pr["prevalence"], color=muted, linestyle="--", linewidth=1.4, label=f"Positive Prevalence = {pr['prevalence']:.3f}")
    _setup_axes(fig, ax, surface, ink, muted, f"Precision-Recall Curve (n={pr['n']})", xlabel="Recall", ylabel="Precision")
    ax.set_xlim(-0.02, 1.02)
    ax.set_ylim(-0.02, 1.02)
    ax.legend(loc="lower left", frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_training_history(history: dict[str, Any], out_path: str | Path, palette: dict[str, Any]) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    accent = palette.get("accent", "#153898")
    sec = palette.get("secondary", "#0284C7")

    epochs = history.get("epochs") or list(range(1, len(history.get("trainLoss", [])) + 1))
    fig, ax = plt.subplots(figsize=(7.2, 4.4), dpi=200)
    if history.get("trainLoss"):
        ax.plot(epochs, history["trainLoss"], color=accent, linewidth=2.2, marker="o", markersize=4, label="Train Loss")
    if history.get("valLoss"):
        ax.plot(epochs, history["valLoss"], color="#DC2626", linewidth=2.2, linestyle="--", marker="s", markersize=4, label="Validation Loss")
    if history.get("trainMetric") and not history.get("trainLoss"):
        ax.plot(epochs, history["trainMetric"], color=accent, linewidth=2.2, label="Train Metric")
    if history.get("valMetric") and not history.get("trainLoss"):
        ax.plot(epochs, history["valMetric"], color=sec, linewidth=2.2, linestyle="--", label="Validation Metric")

    _setup_axes(fig, ax, surface, ink, muted, "Training History Curve", xlabel="Epoch", ylabel="Loss / Metric")
    ax.legend(frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)


def plot_time_series(ts: dict[str, Any], unit: str, out_path: str | Path, palette: dict[str, Any]) -> str:
    surface = palette.get("surface", "#F8FAFC")
    ink = palette.get("ink", "#0F172A")
    muted = palette.get("muted", "#475569")
    accent = palette.get("accent", "#153898")

    dates = ts["dates"]
    x_idx = np.arange(len(dates))
    fig, ax = plt.subplots(figsize=(7.6, 4.4), dpi=200)
    ax.plot(x_idx, ts["values"], color=accent, linewidth=1.8, alpha=0.85, label="Observed")
    ax.plot(x_idx, ts["rollingMean"], color="#D97706", linewidth=2.3, linestyle="--", label=f"Rolling Mean (w={ts['rollingWindow']})")

    tick_step = max(1, len(dates) // 8)
    ax.set_xticks(x_idx[::tick_step])
    ax.set_xticklabels([dates[i] for i in x_idx[::tick_step]], rotation=25, ha="right")
    yl = f"{ts['valCol']} ({unit})" if unit else ts["valCol"]
    _setup_axes(fig, ax, surface, ink, muted, f"Time Series: {ts['valCol']} ({ts['startDate']} to {ts['endDate']})", xlabel=ts["dateCol"], ylabel=yl)
    ax.legend(frameon=False, fontsize=9.5, labelcolor=ink)
    fig.tight_layout()
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, facecolor=surface)
    plt.close(fig)
    return str(out)
