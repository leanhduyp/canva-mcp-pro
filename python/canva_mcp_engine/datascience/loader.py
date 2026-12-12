"""Read-only multi-format Data Science dataset loader (CSV, JSON, XLSX, Parquet, Markdown, Statistical Dict)."""

from __future__ import annotations

import hashlib
import io
import json
import re
from pathlib import Path
from typing import Any

import pandas as pd


def sha256_file_bytes(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_locale_number(val: Any, locale: str = "en") -> Any:
    """Convert Vietnamese comma-decimal strings (e.g. '1.234,56' or '-0,75') when locale='vi'."""
    if not isinstance(val, str):
        return val
    s = val.strip()
    if s == "":
        return None
    if locale != "vi":
        return val
    # Match optional sign, optional thousands dots + decimal comma (e.g. 1.234,56 or -12,5)
    if re.fullmatch(r"[+-]?\d{1,3}(\.\d{3})+(,\d+)?", s):
        s_norm = s.replace(".", "").replace(",", ".")
        try:
            return float(s_norm)
        except ValueError:
            return val
    if re.fullmatch(r"[+-]?\d+,\d+", s):
        try:
            return float(s.replace(",", "."))
        except ValueError:
            return val
    return val


def _apply_vi_numeric_coercion(df: pd.DataFrame, locale: str) -> pd.DataFrame:
    if locale != "vi":
        return df
    out = df.copy()
    for col in out.columns:
        if pd.api.types.is_object_dtype(out[col]) or pd.api.types.is_string_dtype(out[col]):
            converted = out[col].map(lambda v: parse_locale_number(v, locale="vi"))
            numeric = pd.to_numeric(converted, errors="coerce")
            non_null_orig = out[col].notna().sum()
            # Coerce column only when every non-null string parsed cleanly as numeric
            if non_null_orig > 0 and int(numeric.notna().sum()) == int(non_null_orig):
                out[col] = numeric
    return out


def parse_markdown_table(md_text: str) -> pd.DataFrame:
    """Extract the first valid GitHub-Flavored Markdown pipe table into a DataFrame."""
    lines = [ln.strip() for ln in md_text.splitlines() if ln.strip().startswith("|")]
    if len(lines) < 3:
        raise ValueError("Markdown input does not contain a valid pipe table (need header, separator, and >=1 row).")

    def split_row(line: str) -> list[str]:
        parts = [cell.strip() for cell in line.strip("|").split("|")]
        return parts

    headers = split_row(lines[0])
    # Verify separator row (--- | :---: | ---:)
    sep_cells = split_row(lines[1])
    if not all(re.fullmatch(r":?-{2,}:?", c.replace(" ", "")) for c in sep_cells if c):
        raise ValueError("Markdown table separator row is invalid.")

    rows: list[list[Any]] = []
    for ln in lines[2:]:
        cells = split_row(ln)
        if len(cells) != len(headers):
            continue
        parsed_cells: list[Any] = []
        for c in cells:
            if c == "" or c.lower() in ("null", "none", "nan"):
                parsed_cells.append(None)
            else:
                try:
                    num = int(c) if re.fullmatch(r"[+-]?\d+", c) else float(c)
                    parsed_cells.append(num)
                except ValueError:
                    parsed_cells.append(c)
        rows.append(parsed_cells)

    if not rows:
        raise ValueError("Markdown table contains 0 data rows.")
    return pd.DataFrame(rows, columns=headers)


def load_datascience_input(
    data_source: str | dict[str, Any] | list[Any],
    *,
    source_format: str = "auto",
    sheet_name: str | int | None = 0,
    locale: str = "en",
    source_label: str | None = None,
    units: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Load tabular data and/or structured statistical JSON without modifying any file on disk."""
    df: pd.DataFrame | None = None
    structured: dict[str, Any] = {}
    meta: dict[str, Any] = {
        "detectedFormat": source_format,
        "sourcePath": None,
        "sourceSha256Before": None,
        "sourceLabel": source_label or "",
        "units": dict(units or {}),
        "locale": locale,
    }

    if isinstance(data_source, list):
        df = pd.DataFrame(data_source)
        meta["detectedFormat"] = "json_records"
    elif isinstance(data_source, dict):
        meta["detectedFormat"] = "structured_json"
        if not meta["sourceLabel"] and data_source.get("source"):
            meta["sourceLabel"] = str(data_source["source"])
        if isinstance(data_source.get("units"), dict):
            meta["units"] = {**{str(k): str(v) for k, v in data_source["units"].items()}, **meta["units"]}
        if isinstance(data_source.get("records"), list):
            df = pd.DataFrame(data_source["records"])
        elif isinstance(data_source.get("data"), list):
            df = pd.DataFrame(data_source["data"])
        structured = dict(data_source)
    else:
        raw_str = str(data_source).strip()
        candidate_path: Path | None = None
        if len(raw_str) < 512 and "\n" not in raw_str:
            p = Path(raw_str)
            if p.exists():
                if not p.is_file():
                    raise ValueError(f"data_source path exists but is not a file: '{p}'")
                candidate_path = p.resolve()

        if candidate_path is not None:
            meta["sourcePath"] = str(candidate_path)
            meta["sourceSha256Before"] = sha256_file_bytes(candidate_path)
            if not meta["sourceLabel"]:
                meta["sourceLabel"] = candidate_path.name
            ext = candidate_path.suffix.lower() if source_format == "auto" else f".{source_format.lstrip('.').lower()}"
            meta["detectedFormat"] = ext.lstrip(".")

            if ext == ".csv":
                df = pd.read_csv(candidate_path)
            elif ext in (".tsv", ".txt"):
                df = pd.read_csv(candidate_path, sep="\t")
            elif ext in (".xlsx", ".xlsm", ".xls"):
                df = pd.read_excel(candidate_path, sheet_name=sheet_name if sheet_name is not None else 0)
            elif ext == ".parquet":
                df = pd.read_parquet(candidate_path)
            elif ext == ".json":
                payload = json.loads(candidate_path.read_text(encoding="utf-8"))
                return _merge_meta(load_datascience_input(payload, locale=locale, source_label=meta["sourceLabel"], units=meta["units"]), meta)
            elif ext in (".md", ".markdown"):
                md_txt = candidate_path.read_text(encoding="utf-8")
                df = parse_markdown_table(md_txt)
            else:
                raise ValueError(f"Unsupported dataset file extension '{ext}'. Supported: .csv, .json, .xlsx, .parquet, .md.")
        else:
            # Inline text detection
            if source_format == "json" or raw_str.startswith("{") or raw_str.startswith("["):
                payload = json.loads(raw_str)
                return _merge_meta(load_datascience_input(payload, locale=locale, source_label=meta["sourceLabel"] or "inline JSON", units=meta["units"]), meta)
            if source_format == "markdown" or (raw_str.startswith("|") and "\n|" in raw_str):
                df = parse_markdown_table(raw_str)
                meta["detectedFormat"] = "markdown"
                if not meta["sourceLabel"]:
                    meta["sourceLabel"] = "inline Markdown table"
            else:
                df = pd.read_csv(io.StringIO(raw_str))
                meta["detectedFormat"] = "csv"
                if not meta["sourceLabel"]:
                    meta["sourceLabel"] = "inline CSV"

    if df is not None:
        df = _apply_vi_numeric_coercion(df, locale)

    if meta["sourcePath"]:
        # Verify read-only contract explicitly
        sha_after = sha256_file_bytes(Path(meta["sourcePath"]))
        if sha_after != meta["sourceSha256Before"]:
            raise RuntimeError("Data integrity violation: input dataset hash changed during read.")

    return {"df": df, "structured": structured, "meta": meta}


def _merge_meta(inner: dict[str, Any], outer_meta: dict[str, Any]) -> dict[str, Any]:
    merged_meta = dict(inner["meta"])
    if outer_meta.get("sourcePath"):
        merged_meta["sourcePath"] = outer_meta["sourcePath"]
        merged_meta["sourceSha256Before"] = outer_meta["sourceSha256Before"]
    if outer_meta.get("sourceLabel") and not merged_meta.get("sourceLabel"):
        merged_meta["sourceLabel"] = outer_meta["sourceLabel"]
    if outer_meta.get("units"):
        merged_meta["units"] = {**outer_meta["units"], **merged_meta.get("units", {})}
    return {"df": inner["df"], "structured": inner["structured"], "meta": merged_meta}
