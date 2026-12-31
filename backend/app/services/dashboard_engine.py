"""Server-side filtering, aggregation, drill-down, and visual data engine for Power BI Studio."""
import io
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import pandas as pd
from app.models import Dataset
from app.security import neutralize_formula_cell
from app.services.file_processor import load_dataset, safe_to_python


def load_active_dataframe(dataset: Dataset) -> pd.DataFrame:
    if dataset.cleaned_path and Path(dataset.cleaned_path).exists():
        return load_dataset(dataset.cleaned_path, "csv")
    return load_dataset(dataset.original_path, dataset.file_type)


def apply_filters(df: pd.DataFrame, filters: Optional[Dict[str, Any]]) -> pd.DataFrame:
    """Apply multi-select categorical, date range, numeric range, and drill-down filters safely."""
    if not filters:
        return df

    working = df.copy()

    # 1. Categorical multi-select filters: {col: [val1, val2]}
    for col, values in (filters.get("categorical") or {}).items():
        if col in working.columns and values:
            allowed = {str(v) for v in values}
            working = working[working[col].astype(str).isin(allowed)]

    # 2. Drill-down breadcrumbs: [{column: "region", value: "North"}, ...]
    for crumb in (filters.get("breadcrumbs") or []):
        col = crumb.get("column")
        val = crumb.get("value")
        if col in working.columns and val is not None:
            working = working[working[col].astype(str) == str(val)]

    # 3. Date range filter: {column: "order_date", start: "2025-01-01", end: "2025-06-30"}
    date_filter = filters.get("date_range") or {}
    d_col = date_filter.get("column")
    if d_col and d_col in working.columns:
        parsed = pd.to_datetime(working[d_col], errors="coerce")
        if date_filter.get("start"):
            working = working[parsed >= pd.to_datetime(date_filter["start"], errors="coerce")]
            parsed = pd.to_datetime(working[d_col], errors="coerce")
        if date_filter.get("end"):
            working = working[parsed <= pd.to_datetime(date_filter["end"], errors="coerce")]

    # 4. Numeric range filter: {column: "revenue", min: 500, max: 5000}
    num_filter = filters.get("numeric_range") or {}
    n_col = num_filter.get("column")
    if n_col and n_col in working.columns:
        nums = pd.to_numeric(working[n_col], errors="coerce")
        if num_filter.get("min") is not None and num_filter.get("min") != "":
            working = working[nums >= float(num_filter["min"])]
            nums = pd.to_numeric(working[n_col], errors="coerce")
        if num_filter.get("max") is not None and num_filter.get("max") != "":
            working = working[nums <= float(num_filter["max"])]

    return working


def detect_hierarchies(df: pd.DataFrame, categorical_cols: List[str]) -> List[List[str]]:
    """Detect valid drill-down hierarchies based on strictly increasing cardinality."""
    valid = [(c, int(df[c].nunique(dropna=True))) for c in categorical_cols if c in df.columns]
    valid = [(c, n) for c, n in valid if 2 <= n <= 50]
    valid.sort(key=lambda x: x[1])
    if len(valid) >= 2:
        return [[c for c, _ in valid[:3]]]
    return []


def aggregate_visual_data(
    df: pd.DataFrame,
    dimension: str,
    measure: str,
    agg: str = "sum",
    secondary_measure: Optional[str] = None,
    limit: int = 12,
) -> List[Dict[str, Any]]:
    """Server-side aggregation for any Recharts visual."""
    if df.empty or dimension not in df.columns:
        return []

    working = df.copy()
    if measure not in working.columns or agg == "count":
        grouped = working.groupby(dimension, dropna=False).size().reset_index(name="value")
        grouped = grouped.sort_values("value", ascending=False).head(limit)
        return [{"name": str(r[dimension]), "value": int(r["value"])} for _, r in grouped.iterrows()]

    working[measure] = pd.to_numeric(working[measure], errors="coerce")
    agg_fn = agg if agg in ("sum", "mean", "min", "max", "count") else "sum"
    grouped = working.groupby(dimension, dropna=False)[measure].agg(agg_fn).reset_index(name="value")

    if secondary_measure and secondary_measure in working.columns and secondary_measure != measure:
        working[secondary_measure] = pd.to_numeric(working[secondary_measure], errors="coerce")
        sec = working.groupby(dimension, dropna=False)[secondary_measure].agg(agg_fn).reset_index(name="value2")
        grouped = grouped.merge(sec, on=dimension, how="left")

    grouped = grouped.sort_values("value", ascending=False).head(limit)
    out = []
    for _, r in grouped.iterrows():
        item = {"name": str(r[dimension]), "value": safe_to_python(r["value"]) or 0}
        if "value2" in grouped.columns:
            item["value2"] = safe_to_python(r["value2"]) or 0
        out.append(item)
    return out


def export_filtered_csv_bytes(dataset: Dataset, filters: Optional[Dict[str, Any]]) -> bytes:
    df = load_active_dataframe(dataset)
    filtered = apply_filters(df, filters).copy()
    for col in filtered.select_dtypes(include=["object"]).columns:
        filtered[col] = filtered[col].apply(neutralize_formula_cell)
    buf = io.StringIO()
    filtered.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8")
