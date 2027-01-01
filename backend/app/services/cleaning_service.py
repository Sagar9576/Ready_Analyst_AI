"""Server-side Manual & AI-Assisted Data Cleaning Engine (non-destructive, preview-first)."""

from __future__ import annotations

import json
import math
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from app.services.llm_service import llm_service


ALLOWED_OPS = {
    "missing_drop_rows",
    "missing_fill_mean",
    "missing_fill_median",
    "missing_fill_mode",
    "missing_fill_custom",
    "missing_ffill",
    "missing_bfill",
    "duplicates_remove",
    "outliers_handle",
    "text_trim",
    "text_case",
    "text_replace",
    "text_standardize_categories",
    "type_to_numeric",
    "type_to_text",
    "type_to_datetime",
    "col_rename",
    "col_delete",
    "col_reorder",
    "row_filter",
    "row_remove_indices",
}


def _safe_val(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, (float, np.floating)):
        if math.isnan(float(val)) or math.isinf(float(val)):
            return None
        return round(float(val), 6)
    if isinstance(val, (int, np.integer)):
        return int(val)
    if isinstance(val, (bool, np.bool_)):
        return bool(val)
    try:
        if pd.isna(val):
            return None
    except Exception:
        pass
    if hasattr(val, "isoformat"):
        return val.isoformat()
    return str(val)


def _coarse_type(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    return "text"


def _detect_inconsistent_categories(series: pd.Series) -> List[Dict[str, Any]]:
    """Find case/whitespace variants such as 'New York', 'new york ', 'NEW YORK'."""
    if pd.api.types.is_numeric_dtype(series) or pd.api.types.is_bool_dtype(series):
        return []
    non_null = series.dropna().astype(str)
    if len(non_null) == 0 or non_null.nunique() > 300:
        return []
    groups: Dict[str, Dict[str, int]] = {}
    counts = non_null.value_counts()
    for raw_val, cnt in counts.items():
        norm = re.sub(r"\s+", " ", raw_val.strip()).lower()
        if not norm:
            continue
        groups.setdefault(norm, {})[raw_val] = int(cnt)

    inconsistencies = []
    for norm, variants in groups.items():
        if len(variants) > 1:
            # Canonical = most frequent trimmed variant (or title-cased if all lowercase)
            sorted_vars = sorted(variants.items(), key=lambda kv: (-kv[1], kv[0]))
            canonical = re.sub(r"\s+", " ", sorted_vars[0][0].strip())
            inconsistencies.append(
                {
                    "normalized": norm,
                    "canonical": canonical,
                    "variants": [{"value": k, "count": v} for k, v in sorted_vars],
                    "affected_rows": sum(v for k, v in variants.items() if k != canonical),
                }
            )
    inconsistencies.sort(key=lambda x: -x["affected_rows"])
    return inconsistencies[:20]


def _detect_date_issues(series: pd.Series, col_name: str) -> Dict[str, Any]:
    """Detect whether a text column looks like dates and count unparseable values."""
    name_hint = any(k in col_name.lower() for k in ("date", "time", "dob", "created", "updated", "timestamp", "day"))
    if pd.api.types.is_numeric_dtype(series) or pd.api.types.is_bool_dtype(series):
        return {"looks_like_date": False, "invalid_count": 0, "invalid_samples": []}
    non_null = series.dropna().astype(str).str.strip()
    non_null = non_null[non_null != ""]
    if len(non_null) == 0:
        return {"looks_like_date": name_hint, "invalid_count": 0, "invalid_samples": []}

    sample = non_null.head(2000)
    parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
    valid_ratio = float(parsed.notna().mean())
    looks_like_date = name_hint or valid_ratio >= 0.65
    if not looks_like_date:
        return {"looks_like_date": False, "invalid_count": 0, "invalid_samples": []}

    if len(non_null) > 2000:
        parsed_full = pd.to_datetime(non_null, errors="coerce", format="mixed")
    else:
        parsed_full = parsed
    invalid_mask = parsed_full.isna()
    invalid_vals = non_null[invalid_mask]
    return {
        "looks_like_date": True,
        "invalid_count": int(invalid_mask.sum()),
        "invalid_samples": [str(v) for v in invalid_vals.head(8).tolist()],
    }


def _outlier_masks(series: pd.Series, method: str = "iqr", threshold: Optional[float] = None) -> Tuple[pd.Series, Dict[str, Any]]:
    numeric = pd.to_numeric(series, errors="coerce")
    valid = numeric.dropna()
    empty_mask = pd.Series(False, index=series.index)
    if len(valid) < 4:
        return empty_mask, {"method": method, "lower": None, "upper": None, "count": 0}

    m = method.strip().lower()
    if m == "zscore":
        thresh = float(threshold if threshold is not None else 3.0)
        mean = float(valid.mean())
        std = float(valid.std(ddof=0))
        if std == 0 or math.isnan(std):
            return empty_mask, {"method": "zscore", "threshold": thresh, "lower": mean, "upper": mean, "count": 0}
        lower = mean - thresh * std
        upper = mean + thresh * std
        mask = numeric.notna() & ((numeric < lower) | (numeric > upper))
        return mask, {
            "method": "zscore",
            "threshold": thresh,
            "mean": round(mean, 4),
            "std": round(std, 4),
            "lower": round(lower, 4),
            "upper": round(upper, 4),
            "count": int(mask.sum()),
        }

    # Default IQR
    thresh = float(threshold if threshold is not None else 1.5)
    q1 = float(valid.quantile(0.25))
    q3 = float(valid.quantile(0.75))
    iqr = q3 - q1
    lower = q1 - thresh * iqr
    upper = q3 + thresh * iqr
    if iqr == 0:
        return empty_mask, {"method": "iqr", "threshold": thresh, "q1": q1, "q3": q3, "lower": lower, "upper": upper, "count": 0}
    mask = numeric.notna() & ((numeric < lower) | (numeric > upper))
    return mask, {
        "method": "iqr",
        "threshold": thresh,
        "q1": round(q1, 4),
        "q3": round(q3, 4),
        "lower": round(lower, 4),
        "upper": round(upper, 4),
        "count": int(mask.sum()),
    }


def _compute_quality_score(df: pd.DataFrame) -> float:
    total_cells = max(1, int(df.shape[0] * max(1, df.shape[1])))
    missing_cells = int(df.isna().sum().sum())
    dup_rows = int(df.duplicated().sum()) if len(df) > 0 else 0
    missing_penalty = (missing_cells / total_cells) * 55.0
    dup_penalty = (dup_rows / max(1, len(df))) * 30.0
    return round(max(0.0, min(100.0, 100.0 - missing_penalty - dup_penalty)), 1)


def profile_dataframe(df: pd.DataFrame, original_df: Optional[pd.DataFrame] = None) -> Dict[str, Any]:
    """Build rich per-column and dataset-level diagnostics for the manual cleaning workspace."""
    rows = int(len(df))
    cols = int(len(df.columns))
    total_missing = int(df.isna().sum().sum()) if cols > 0 else 0
    dup_rows = int(df.duplicated().sum()) if rows > 0 else 0
    quality_score = _compute_quality_score(df)

    column_profiles: List[Dict[str, Any]] = []
    for col in df.columns:
        s = df[col]
        ctype = _coarse_type(s)
        missing_cnt = int(s.isna().sum())
        missing_pct = round((missing_cnt / max(1, rows)) * 100.0, 1) if rows > 0 else 0.0
        non_null = s.dropna()
        unique_cnt = int(non_null.nunique())
        dup_cnt = int(len(non_null) - unique_cnt)

        stats: Dict[str, Any] = {
            "name": str(col),
            "dtype": str(s.dtype),
            "coarse_type": ctype,
            "missing_count": missing_cnt,
            "missing_pct": missing_pct,
            "unique_count": unique_cnt,
            "duplicate_count": dup_cnt,
            "mode": _safe_val(non_null.mode().iloc[0]) if len(non_null) > 0 and len(non_null.mode()) > 0 else None,
            "sample_values": [_safe_val(v) for v in non_null.head(5).tolist()],
            "mean": None,
            "median": None,
            "min": None,
            "max": None,
            "iqr_outliers": 0,
            "zscore_outliers": 0,
            "inconsistent_categories": [],
            "invalid_date_count": 0,
            "invalid_date_samples": [],
            "looks_like_date": False,
        }

        if ctype == "numeric" and len(non_null) > 0:
            stats["mean"] = _safe_val(non_null.mean())
            stats["median"] = _safe_val(non_null.median())
            stats["min"] = _safe_val(non_null.min())
            stats["max"] = _safe_val(non_null.max())
            _, iqr_meta = _outlier_masks(s, "iqr", 1.5)
            _, z_meta = _outlier_masks(s, "zscore", 3.0)
            stats["iqr_outliers"] = iqr_meta["count"]
            stats["zscore_outliers"] = z_meta["count"]
        elif ctype == "text":
            stats["inconsistent_categories"] = _detect_inconsistent_categories(s)
            d_info = _detect_date_issues(s, str(col))
            stats["looks_like_date"] = d_info["looks_like_date"]
            stats["invalid_date_count"] = d_info["invalid_count"]
            stats["invalid_date_samples"] = d_info["invalid_samples"]

        column_profiles.append(stats)

    summary = {
        "row_count": rows,
        "column_count": cols,
        "total_missing": total_missing,
        "duplicate_rows": dup_rows,
        "quality_score": quality_score,
        "columns": column_profiles,
    }

    if original_df is not None:
        orig_rows = int(len(original_df))
        orig_cols = int(len(original_df.columns))
        orig_missing = int(original_df.isna().sum().sum()) if orig_cols > 0 else 0
        orig_dups = int(original_df.duplicated().sum()) if orig_rows > 0 else 0
        orig_q = _compute_quality_score(original_df)
        summary["comparison"] = {
            "original": {
                "row_count": orig_rows,
                "column_count": orig_cols,
                "total_missing": orig_missing,
                "duplicate_rows": orig_dups,
                "quality_score": orig_q,
            },
            "current": {
                "row_count": rows,
                "column_count": cols,
                "total_missing": total_missing,
                "duplicate_rows": dup_rows,
                "quality_score": quality_score,
            },
            "deltas": {
                "rows": rows - orig_rows,
                "columns": cols - orig_cols,
                "missing": total_missing - orig_missing,
                "duplicates": dup_rows - orig_dups,
                "quality_score": round(quality_score - orig_q, 1),
            },
        }
    return summary


def query_cleaning_table(
    df: pd.DataFrame,
    page: int = 1,
    page_size: int = 25,
    search: Optional[str] = None,
    filter_column: Optional[str] = None,
    filter_operator: Optional[str] = None,
    filter_value: Optional[str] = None,
    sort_by: Optional[str] = None,
    sort_dir: str = "asc",
) -> Dict[str, Any]:
    """Server-side paginated, searchable, filterable table view preserving original row indices."""
    working = df.copy()
    working.insert(0, "__row_idx__", list(range(len(working))))

    if filter_column and filter_column in df.columns and filter_operator:
        mask = _build_condition_mask(df, filter_column, filter_operator, filter_value)
        working = working[mask.values]

    if search and search.strip():
        needle = search.strip().lower()
        data_cols = [c for c in working.columns if c != "__row_idx__"]
        if data_cols:
            match = working[data_cols].astype(str).apply(lambda col: col.str.lower().str.contains(needle, regex=False, na=False)).any(axis=1)
            working = working[match]

    if sort_by and sort_by in df.columns:
        working = working.sort_values(by=sort_by, ascending=(sort_dir != "desc"), na_position="last")

    total = int(len(working))
    start = (page - 1) * page_size
    end = start + page_size
    sliced = working.iloc[start:end]

    rows_out: List[Dict[str, Any]] = []
    columns = [str(c) for c in df.columns]
    for _, row in sliced.iterrows():
        rec: Dict[str, Any] = {"__row_idx__": int(row["__row_idx__"])}
        for c in columns:
            rec[c] = _safe_val(row[c])
        rows_out.append(rec)

    return {
        "columns": columns,
        "rows": rows_out,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


def inspect_duplicates(df: pd.DataFrame, subset_columns: Optional[List[str]] = None, limit: int = 50) -> Dict[str, Any]:
    subset = [c for c in (subset_columns or []) if c in df.columns] or None
    dup_all_mask = df.duplicated(subset=subset, keep=False)
    dup_remove_mask = df.duplicated(subset=subset, keep="first")
    indices_all = [int(i) for i in np.where(dup_all_mask.values)[0]]
    indices_removable = [int(i) for i in np.where(dup_remove_mask.values)[0]]

    sample_rows = []
    for idx in indices_all[:limit]:
        rec = {"__row_idx__": idx, "__removable__": idx in set(indices_removable)}
        for col in df.columns:
            rec[str(col)] = _safe_val(df.iloc[idx][col])
        sample_rows.append(rec)

    return {
        "subset_columns": subset or list(df.columns),
        "total_duplicate_rows": len(indices_removable),
        "total_involved_rows": len(indices_all),
        "removable_indices": indices_removable[:500],
        "columns": [str(c) for c in df.columns],
        "affected_rows": sample_rows,
    }


def inspect_outliers(
    df: pd.DataFrame,
    column: str,
    method: str = "iqr",
    threshold: Optional[float] = None,
    limit: int = 50,
) -> Dict[str, Any]:
    if column not in df.columns:
        raise ValueError(f"Column '{column}' not found in dataset.")
    mask, meta = _outlier_masks(df[column], method=method, threshold=threshold)
    indices = [int(i) for i in np.where(mask.values)[0]]

    sample_rows = []
    for idx in indices[:limit]:
        rec = {"__row_idx__": idx}
        for col in df.columns:
            rec[str(col)] = _safe_val(df.iloc[idx][col])
        sample_rows.append(rec)

    return {
        "column": column,
        **meta,
        "affected_indices": indices[:500],
        "columns": [str(c) for c in df.columns],
        "affected_rows": sample_rows,
    }


def _build_condition_mask(df: pd.DataFrame, column: str, operator: str, value: Any) -> pd.Series:
    if column not in df.columns:
        raise ValueError(f"Column '{column}' not found.")
    s = df[column]
    op = operator.strip().lower()

    if op == "is_null":
        return s.isna() | (s.astype(str).str.strip() == "")
    if op == "not_null":
        return s.notna() & (s.astype(str).str.strip() != "")

    if op in ("gt", "gte", "lt", "lte"):
        try:
            num_val = float(value)
        except (TypeError, ValueError):
            raise ValueError(f"Operator '{op}' requires a numeric comparison value.")
        num_s = pd.to_numeric(s, errors="coerce")
        if op == "gt":
            return num_s > num_val
        if op == "gte":
            return num_s >= num_val
        if op == "lt":
            return num_s < num_val
        return num_s <= num_val

    str_val = "" if value is None else str(value)
    str_s = s.fillna("").astype(str)
    if op == "equals":
        return str_s.str.strip().str.lower() == str_val.strip().lower()
    if op == "not_equals":
        return str_s.str.strip().str.lower() != str_val.strip().lower()
    if op == "contains":
        return str_s.str.lower().str.contains(str_val.lower(), regex=False, na=False)
    raise ValueError(f"Unsupported filter operator '{operator}'.")


def execute_operation(df: pd.DataFrame, op_type: str, params: Dict[str, Any]) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Apply a cleaning operation on a copy of df and return (new_df, detailed_preview_metadata)."""
    if op_type not in ALLOWED_OPS:
        raise ValueError(f"Unsupported cleaning operation '{op_type}'.")

    orig = df.reset_index(drop=True)
    result = orig.copy()
    rows_before = int(len(orig))
    cols_before = int(len(orig.columns))
    diff_samples: List[Dict[str, Any]] = []
    warnings: List[str] = []
    failed_conversions: Dict[str, Any] = {"count": 0, "samples": []}
    affected_rows = 0
    affected_columns: List[str] = []
    summary = ""

    def _require_cols(param_cols: Optional[List[str]], single_col: Optional[str] = None) -> List[str]:
        cols = list(param_cols or [])
        if single_col:
            cols = [single_col]
        cols = [c for c in cols if c in result.columns]
        if not cols:
            raise ValueError("Please select at least one valid column for this operation.")
        return cols

    def _record_cell_diffs(col: str, before_s: pd.Series, after_s: pd.Series, cap: int = 20) -> int:
        changed = 0
        for idx in range(len(before_s)):
            b = _safe_val(before_s.iloc[idx])
            a = _safe_val(after_s.iloc[idx])
            if b != a:
                changed += 1
                if len(diff_samples) < cap:
                    diff_samples.append({"row_index": idx, "column": col, "before": b, "after": a})
        return changed

    # -------------------------------------------------------------------------
    # 1. MISSING VALUES
    # -------------------------------------------------------------------------
    if op_type == "missing_drop_rows":
        subset = [c for c in (params.get("columns") or []) if c in result.columns]
        if params.get("column") and params["column"] in result.columns:
            subset = [params["column"]]
        affected_columns = subset or list(result.columns)
        mask_drop = result[subset].isna().any(axis=1) if subset else result.isna().any(axis=1)
        drop_indices = [int(i) for i in np.where(mask_drop.values)[0]]
        affected_rows = len(drop_indices)
        for idx in drop_indices[:15]:
            diff_samples.append(
                {
                    "row_index": idx,
                    "column": ", ".join(affected_columns[:3]),
                    "before": {c: _safe_val(orig.iloc[idx][c]) for c in affected_columns[:4]},
                    "after": "[ROW REMOVED]",
                }
            )
        result = result[~mask_drop].reset_index(drop=True)
        summary = f"Remove {affected_rows:,} row(s) containing missing values in {', '.join(affected_columns[:3])}."

    elif op_type in ("missing_fill_mean", "missing_fill_median", "missing_fill_mode", "missing_fill_custom", "missing_ffill", "missing_bfill"):
        cols = _require_cols(params.get("columns"), params.get("column"))
        affected_columns = cols
        changed_rows_set: set[int] = set()
        for col in cols:
            before_s = result[col].copy()
            null_mask = before_s.isna()
            if op_type == "missing_fill_mean":
                num = pd.to_numeric(before_s, errors="coerce")
                if num.dropna().empty:
                    raise ValueError(f"Column '{col}' has no numeric values for mean imputation.")
                fill_val = round(float(num.mean()), 4)
                result[col] = num.fillna(fill_val)
            elif op_type == "missing_fill_median":
                num = pd.to_numeric(before_s, errors="coerce")
                if num.dropna().empty:
                    raise ValueError(f"Column '{col}' has no numeric values for median imputation.")
                fill_val = round(float(num.median()), 4)
                result[col] = num.fillna(fill_val)
            elif op_type == "missing_fill_mode":
                modes = before_s.dropna().mode()
                if modes.empty:
                    raise ValueError(f"Column '{col}' has no non-null values to compute mode.")
                fill_val = modes.iloc[0]
                result[col] = before_s.fillna(fill_val)
            elif op_type == "missing_fill_custom":
                custom_val = params.get("value")
                if custom_val is None or custom_val == "":
                    raise ValueError("Provide a custom fill value.")
                if pd.api.types.is_numeric_dtype(before_s):
                    try:
                        custom_val = float(custom_val)
                    except (TypeError, ValueError):
                        result[col] = before_s.astype(object)
                result[col] = result[col].fillna(custom_val)
            elif op_type == "missing_ffill":
                result[col] = before_s.ffill()
            elif op_type == "missing_bfill":
                result[col] = before_s.bfill()

            for idx in np.where(null_mask.values)[0]:
                if _safe_val(result[col].iloc[idx]) != _safe_val(before_s.iloc[idx]):
                    changed_rows_set.add(int(idx))
                    if len(diff_samples) < 20:
                        diff_samples.append(
                            {
                                "row_index": int(idx),
                                "column": col,
                                "before": None,
                                "after": _safe_val(result[col].iloc[idx]),
                            }
                        )
        affected_rows = len(changed_rows_set)
        label_map = {
            "missing_fill_mean": "mean",
            "missing_fill_median": "median",
            "missing_fill_mode": "mode",
            "missing_fill_custom": f"custom value '{params.get('value')}'",
            "missing_ffill": "forward fill",
            "missing_bfill": "backward fill",
        }
        summary = f"Fill {affected_rows:,} missing cell(s) in {', '.join(cols)} using {label_map[op_type]}."

    # -------------------------------------------------------------------------
    # 2. DUPLICATES
    # -------------------------------------------------------------------------
    elif op_type == "duplicates_remove":
        subset = [c for c in (params.get("columns") or []) if c in result.columns] or None
        affected_columns = subset or list(result.columns)
        explicit_indices = params.get("row_indices")
        if explicit_indices is not None and len(explicit_indices) > 0:
            drop_set = {int(i) for i in explicit_indices if 0 <= int(i) < rows_before}
            mask_drop = pd.Series([i in drop_set for i in range(rows_before)])
        else:
            keep_opt = (params.get("keep") or "first").lower()
            keep_arg: Any = False if keep_opt == "none" else ("last" if keep_opt == "last" else "first")
            mask_drop = result.duplicated(subset=subset, keep=keep_arg)

        drop_indices = [int(i) for i in np.where(mask_drop.values)[0]]
        affected_rows = len(drop_indices)
        for idx in drop_indices[:15]:
            diff_samples.append(
                {
                    "row_index": idx,
                    "column": ", ".join(affected_columns[:3]),
                    "before": {c: _safe_val(orig.iloc[idx][c]) for c in affected_columns[:4]},
                    "after": "[DUPLICATE REMOVED]",
                }
            )
        result = result[~mask_drop].reset_index(drop=True)
        summary = f"Remove {affected_rows:,} duplicate row(s) based on {', '.join(affected_columns[:4])}."

    # -------------------------------------------------------------------------
    # 3. OUTLIERS
    # -------------------------------------------------------------------------
    elif op_type == "outliers_handle":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid numeric column for outlier handling.")
        method = (params.get("method") or "iqr").lower()
        threshold = params.get("threshold")
        action = (params.get("action") or "cap").lower()  # remove | cap | retain
        if action not in ("remove", "cap", "retain"):
            raise ValueError("Outlier action must be 'remove', 'cap', or 'retain'.")

        affected_columns = [col]
        mask, meta = _outlier_masks(result[col], method=method, threshold=threshold)
        out_indices = [int(i) for i in np.where(mask.values)[0]]
        affected_rows = len(out_indices)

        if action == "remove":
            for idx in out_indices[:15]:
                diff_samples.append({"row_index": idx, "column": col, "before": _safe_val(orig.iloc[idx][col]), "after": "[ROW REMOVED]"})
            result = result[~mask].reset_index(drop=True)
            summary = f"Remove {affected_rows:,} {method.upper()} outlier row(s) in '{col}'."
        elif action == "cap":
            lower = meta.get("lower")
            upper = meta.get("upper")
            num = pd.to_numeric(result[col], errors="coerce")
            if lower is not None and upper is not None:
                capped = num.clip(lower=lower, upper=upper)
                _record_cell_diffs(col, result[col], capped)
                result[col] = capped
            summary = f"Cap {affected_rows:,} {method.upper()} outlier(s) in '{col}' to [{lower}, {upper}]."
        else:
            for idx in out_indices[:10]:
                v = _safe_val(orig.iloc[idx][col])
                diff_samples.append({"row_index": idx, "column": col, "before": v, "after": v})
            summary = f"Retained {affected_rows:,} detected {method.upper()} outlier(s) in '{col}' (no data modified)."

    # -------------------------------------------------------------------------
    # 4. TEXT CLEANING
    # -------------------------------------------------------------------------
    elif op_type == "text_trim":
        cols = _require_cols(params.get("columns"), params.get("column"))
        affected_columns = cols
        total_changed = 0
        for col in cols:
            before_s = result[col].copy()
            after_s = before_s.map(lambda v: re.sub(r"\s+", " ", v.strip()) if isinstance(v, str) else v)
            total_changed += _record_cell_diffs(col, before_s, after_s)
            result[col] = after_s
        affected_rows = total_changed
        summary = f"Trimmed whitespace on {affected_rows:,} value(s) in {', '.join(cols)}."

    elif op_type == "text_case":
        cols = _require_cols(params.get("columns"), params.get("column"))
        case_mode = (params.get("case") or "title").lower()
        if case_mode not in ("upper", "lower", "title"):
            raise ValueError("Text case must be 'upper', 'lower', or 'title'.")
        affected_columns = cols
        total_changed = 0
        fn = {"upper": str.upper, "lower": str.lower, "title": str.title}[case_mode]
        for col in cols:
            before_s = result[col].copy()
            after_s = before_s.map(lambda v: fn(v) if isinstance(v, str) else v)
            total_changed += _record_cell_diffs(col, before_s, after_s)
            result[col] = after_s
        affected_rows = total_changed
        summary = f"Converted {affected_rows:,} text value(s) in {', '.join(cols)} to {case_mode} case."

    elif op_type == "text_replace":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid column for value replacement.")
        find_val = str(params.get("find", ""))
        replace_val = str(params.get("replace", ""))
        exact = bool(params.get("exact", False))
        use_regex = bool(params.get("regex", False))
        if find_val == "":
            raise ValueError("Specify the value or pattern to find.")
        affected_columns = [col]
        before_s = result[col].copy()
        if exact:
            after_s = before_s.map(lambda v: replace_val if (v is not None and not pd.isna(v) and str(v) == find_val) else v)
        else:
            after_s = before_s.map(
                lambda v: (re.sub(find_val, replace_val, str(v)) if use_regex else str(v).replace(find_val, replace_val))
                if (v is not None and not pd.isna(v))
                else v
            )
        affected_rows = _record_cell_diffs(col, before_s, after_s)
        result[col] = after_s
        summary = f"Replaced '{find_val}' with '{replace_val}' across {affected_rows:,} row(s) in '{col}'."

    elif op_type == "text_standardize_categories":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid column to standardize categories.")
        affected_columns = [col]
        before_s = result[col].copy()
        mapping: Dict[str, str] = params.get("mapping") or {}

        if not mapping:
            # Auto-build canonical mapping from detected inconsistent case/whitespace variants
            inconsistencies = _detect_inconsistent_categories(before_s)
            for grp in inconsistencies:
                canon = grp["canonical"]
                for var in grp["variants"]:
                    if var["value"] != canon:
                        mapping[var["value"]] = canon

        if mapping:
            after_s = before_s.map(lambda v: mapping.get(str(v), v) if (v is not None and not pd.isna(v)) else v)
        else:
            # Fall back to trimming + title casing cleanly
            after_s = before_s.map(lambda v: re.sub(r"\s+", " ", v.strip()).title() if isinstance(v, str) else v)
        affected_rows = _record_cell_diffs(col, before_s, after_s)
        result[col] = after_s
        summary = f"Standardized {affected_rows:,} inconsistent category value(s) in '{col}'."

    # -------------------------------------------------------------------------
    # 5. DATA TYPE CONVERSIONS (WITH FAILED-CONVERSION VALIDATION)
    # -------------------------------------------------------------------------
    elif op_type == "type_to_numeric":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid column to convert to numeric.")
        affected_columns = [col]
        before_s = result[col].copy()
        # Clean common currency/comma symbols before parsing
        cleaned_str = before_s.map(
            lambda v: re.sub(r"[,$€£¥%\s]", "", str(v)) if (v is not None and not pd.isna(v)) else v
        )
        converted = pd.to_numeric(cleaned_str, errors="coerce")
        failed_mask = before_s.notna() & (before_s.astype(str).str.strip() != "") & converted.isna()
        fail_indices = [int(i) for i in np.where(failed_mask.values)[0]]
        failed_conversions = {
            "count": len(fail_indices),
            "samples": [{"row_index": i, "value": _safe_val(before_s.iloc[i])} for i in fail_indices[:15]],
        }
        if fail_indices:
            warnings.append(
                f"{len(fail_indices):,} non-numeric value(s) could not be converted and will become null (e.g., '{_safe_val(before_s.iloc[fail_indices[0]])}')."
            )
        affected_rows = _record_cell_diffs(col, before_s, converted)
        result[col] = converted
        summary = f"Convert '{col}' to numeric ({affected_rows:,} values converted, {len(fail_indices):,} failed)."

    elif op_type == "type_to_text":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid column to convert to text.")
        affected_columns = [col]
        before_s = result[col].copy()
        converted = before_s.map(lambda v: None if (v is None or pd.isna(v)) else str(v))
        affected_rows = int(before_s.notna().sum())
        for idx in range(min(15, rows_before)):
            if before_s.iloc[idx] is not None and not pd.isna(before_s.iloc[idx]):
                diff_samples.append({"row_index": idx, "column": col, "before": _safe_val(before_s.iloc[idx]), "after": str(before_s.iloc[idx])})
        result[col] = converted
        summary = f"Convert '{col}' to text ({affected_rows:,} non-null values)."

    elif op_type == "type_to_datetime":
        col = params.get("column")
        if not col or col not in result.columns:
            raise ValueError("Select a valid column to convert to dates.")
        affected_columns = [col]
        before_s = result[col].copy()
        parsed = pd.to_datetime(before_s, errors="coerce", format="mixed")
        failed_mask = before_s.notna() & (before_s.astype(str).str.strip() != "") & parsed.isna()
        fail_indices = [int(i) for i in np.where(failed_mask.values)[0]]
        failed_conversions = {
            "count": len(fail_indices),
            "samples": [{"row_index": i, "value": _safe_val(before_s.iloc[i])} for i in fail_indices[:15]],
        }
        if fail_indices:
            warnings.append(
                f"{len(fail_indices):,} invalid date value(s) failed parsing and will become null (e.g., '{_safe_val(before_s.iloc[fail_indices[0]])}')."
            )
        formatted = parsed.dt.strftime("%Y-%m-%d").where(parsed.notna(), None)
        affected_rows = _record_cell_diffs(col, before_s, formatted)
        result[col] = formatted
        summary = f"Convert '{col}' to standardized ISO dates ({affected_rows:,} values updated, {len(fail_indices):,} invalid)."

    # -------------------------------------------------------------------------
    # 6. COLUMN OPERATIONS
    # -------------------------------------------------------------------------
    elif op_type == "col_rename":
        col = params.get("column")
        new_name = (params.get("new_name") or "").strip()
        if not col or col not in result.columns:
            raise ValueError("Select a valid column to rename.")
        if not new_name:
            raise ValueError("New column name cannot be empty.")
        if new_name in result.columns and new_name != col:
            raise ValueError(f"Column '{new_name}' already exists.")
        affected_columns = [col]
        affected_rows = rows_before
        diff_samples.append({"row_index": 0, "column": "Header", "before": col, "after": new_name})
        result = result.rename(columns={col: new_name})
        summary = f"Rename column '{col}' → '{new_name}'."

    elif op_type == "col_delete":
        cols = _require_cols(params.get("columns"), params.get("column"))
        if len(cols) >= cols_before:
            raise ValueError("Cannot delete all columns from a dataset.")
        affected_columns = cols
        affected_rows = rows_before
        for c in cols:
            diff_samples.append({"row_index": 0, "column": c, "before": f"Column '{c}'", "after": "[COLUMN DELETED]"})
        result = result.drop(columns=cols)
        summary = f"Delete {len(cols)} column(s): {', '.join(cols)}."

    elif op_type == "col_reorder":
        order = params.get("order") or []
        if not isinstance(order, list) or len(order) == 0:
            raise ValueError("Provide a column order list.")
        valid_order = [c for c in order if c in result.columns]
        remaining = [c for c in result.columns if c not in valid_order]
        final_order = valid_order + remaining
        affected_columns = final_order
        affected_rows = rows_before
        diff_samples.append({"row_index": 0, "column": "Column Order", "before": ", ".join(list(orig.columns)[:6]), "after": ", ".join(final_order[:6])})
        result = result[final_order]
        summary = f"Reordered {len(final_order)} columns."

    # -------------------------------------------------------------------------
    # 7. ROW OPERATIONS
    # -------------------------------------------------------------------------
    elif op_type == "row_filter":
        col = params.get("column")
        operator = params.get("operator") or "equals"
        val = params.get("value")
        action = (params.get("action") or "keep").lower()  # keep | remove
        affected_columns = [col]
        cond_mask = _build_condition_mask(result, col, operator, val)
        drop_mask = cond_mask if action == "remove" else ~cond_mask
        drop_indices = [int(i) for i in np.where(drop_mask.values)[0]]
        affected_rows = len(drop_indices)
        for idx in drop_indices[:15]:
            diff_samples.append({"row_index": idx, "column": col, "before": _safe_val(orig.iloc[idx][col]), "after": "[ROW FILTERED OUT]"})
        result = result[~drop_mask].reset_index(drop=True)
        summary = f"Filter rows ({action} where '{col}' {operator} '{val}'): removed {affected_rows:,} row(s), kept {len(result):,}."

    elif op_type == "row_remove_indices":
        raw_indices = params.get("row_indices") or []
        drop_set = {int(i) for i in raw_indices if 0 <= int(i) < rows_before}
        if not drop_set:
            raise ValueError("Select at least one valid row index to remove.")
        mask_drop = pd.Series([i in drop_set for i in range(rows_before)])
        affected_rows = len(drop_set)
        affected_columns = list(result.columns)[:4]
        for idx in sorted(drop_set)[:15]:
            diff_samples.append(
                {
                    "row_index": idx,
                    "column": "Selected Row",
                    "before": {c: _safe_val(orig.iloc[idx][c]) for c in affected_columns},
                    "after": "[ROW REMOVED]",
                }
            )
        result = result[~mask_drop].reset_index(drop=True)
        summary = f"Removed {affected_rows:,} selected row(s)."

    preview_rows = []
    preview_cols = [str(c) for c in result.columns]
    for i in range(min(20, len(result))):
        rec = {"__row_idx__": i}
        for c in preview_cols:
            rec[c] = _safe_val(result.iloc[i][c])
        preview_rows.append(rec)

    meta = {
        "op_type": op_type,
        "params": params,
        "summary": summary,
        "affected_rows": int(affected_rows),
        "affected_columns": affected_columns,
        "rows_before": rows_before,
        "rows_after": int(len(result)),
        "cols_before": cols_before,
        "cols_after": int(len(result.columns)),
        "failed_conversions": failed_conversions,
        "diff_samples": diff_samples,
        "warnings": warnings,
        "preview_columns": preview_cols,
        "preview_rows": preview_rows,
    }
    return result, meta


def _find_matching_columns(prompt_lower: str, columns: List[str]) -> List[str]:
    matches = []
    for c in columns:
        cl = c.lower()
        tokens = [t for t in re.split(r"[\s_\-]+", cl) if len(t) >= 3]
        if cl in prompt_lower or any(t in prompt_lower for t in tokens):
            matches.append(c)
    return matches


def suggest_ai_cleaning_operations(df: pd.DataFrame, prompt: str, profile: Dict[str, Any]) -> Dict[str, Any]:
    """Generate approval-required cleaning proposals from natural language + real dataset profile."""
    prompt_clean = (prompt or "").strip()
    p_low = prompt_clean.lower()
    cols = [c["name"] for c in profile.get("columns", [])]
    col_map = {c["name"]: c for c in profile.get("columns", [])}
    mentioned_cols = _find_matching_columns(p_low, cols)

    proposals: List[Dict[str, Any]] = []

    def _add_proposal(op_type: str, params: Dict[str, Any], reason: str):
        try:
            _, preview = execute_operation(df, op_type, params)
            proposals.append(
                {
                    "id": f"prop-{len(proposals) + 1}",
                    "op_type": op_type,
                    "params": params,
                    "reason": reason,
                    "preview": preview,
                }
            )
        except Exception:
            pass

    # 1. Inconsistent categories / cities / product names / text standardization
    if any(k in p_low for k in ("inconsistent", "standardize", "city", "cities", "category", "categories", "product", "trim", "whitespace", "casing")):
        target_cols = mentioned_cols or [
            c["name"] for c in profile["columns"] if c["inconsistent_categories"] or c["coarse_type"] == "text"
        ]
        added = False
        for c in target_cols[:4]:
            info = col_map.get(c, {})
            if info.get("inconsistent_categories"):
                _add_proposal(
                    "text_standardize_categories",
                    {"column": c},
                    f"Detected {len(info['inconsistent_categories'])} inconsistent case/spacing variant group(s) in '{c}'.",
                )
                added = True
            elif c in mentioned_cols and info.get("coarse_type") == "text":
                _add_proposal("text_trim", {"column": c}, f"Trim extra whitespace in '{c}'.")
                _add_proposal("text_case", {"column": c, "case": "title"}, f"Normalize capitalization in '{c}' to Title Case.")
                added = True
        if not added:
            for c in profile["columns"]:
                if c["coarse_type"] == "text":
                    _add_proposal("text_trim", {"column": c["name"]}, f"Trim whitespace across text column '{c['name']}'.")
                    break

    # 2. Missing values
    if any(k in p_low for k in ("missing", "null", "nan", "empty", "blank", "impute", "fill")):
        target_cols = [c for c in mentioned_cols if col_map.get(c, {}).get("missing_count", 0) > 0]
        if not target_cols:
            target_cols = [c["name"] for c in profile["columns"] if c["missing_count"] > 0]
        for c in target_cols[:4]:
            info = col_map[c]
            if info["coarse_type"] == "numeric":
                op = "missing_fill_mean" if "mean" in p_low else ("missing_drop_rows" if "drop" in p_low or "remove" in p_low else "missing_fill_median")
                _add_proposal(
                    op,
                    {"column": c},
                    f"Column '{c}' has {info['missing_count']} missing value(s) ({info['missing_pct']}%). Recommending {op.replace('missing_', '').replace('_', ' ')}.",
                )
            else:
                op = "missing_drop_rows" if ("drop" in p_low or "remove" in p_low) else "missing_fill_mode"
                _add_proposal(
                    op,
                    {"column": c},
                    f"Categorical column '{c}' has {info['missing_count']} missing value(s) ({info['missing_pct']}%).",
                )

    # 3. Invalid dates / date parsing
    if any(k in p_low for k in ("date", "dates", "timestamp", "dob", "invalid date")):
        target_cols = mentioned_cols or [c["name"] for c in profile["columns"] if c.get("looks_like_date")]
        for c in target_cols[:3]:
            info = col_map.get(c, {})
            _add_proposal(
                "type_to_datetime",
                {"column": c},
                f"Validate and standardize date strings in '{c}' ({info.get('invalid_date_count', 0)} invalid value(s) detected).",
            )

    # 4. Duplicates
    if any(k in p_low for k in ("duplicate", "duplicates", "dedup", "deduplicate")):
        subset = mentioned_cols if mentioned_cols else []
        _add_proposal(
            "duplicates_remove",
            {"columns": subset, "keep": "first"},
            f"Detected {profile.get('duplicate_rows', 0)} duplicate row(s). Keep first occurrence and remove repeats.",
        )

    # 5. Outliers
    if any(k in p_low for k in ("outlier", "outliers", "anomaly", "anomalies", "extreme", "cap")):
        method = "zscore" if "z" in p_low or "z-score" in p_low else "iqr"
        action = "remove" if "remove" in p_low or "drop" in p_low else "cap"
        target_cols = mentioned_cols or [
            c["name"] for c in profile["columns"] if c.get("iqr_outliers", 0) > 0 or c.get("zscore_outliers", 0) > 0
        ]
        for c in target_cols[:3]:
            _add_proposal(
                "outliers_handle",
                {"column": c, "method": method, "action": action},
                f"Handle {method.upper()} outliers in '{c}' via '{action}'.",
            )

    # 6. Numeric conversion
    if any(k in p_low for k in ("numeric", "number", "float", "integer", "currency", "convert")):
        target_cols = mentioned_cols or [c["name"] for c in profile["columns"] if c["coarse_type"] == "text"][:2]
        for c in target_cols[:2]:
            _add_proposal("type_to_numeric", {"column": c}, f"Parse numeric values in '{c}' and flag failed conversions.")

    # 7. General audit fallback (if prompt is broad like "suggest cleaning steps" or nothing matched yet)
    if not proposals:
        if profile.get("duplicate_rows", 0) > 0:
            _add_proposal("duplicates_remove", {"columns": [], "keep": "first"}, f"Remove {profile['duplicate_rows']} exact duplicate row(s).")
        for c in profile["columns"]:
            if c.get("inconsistent_categories"):
                _add_proposal("text_standardize_categories", {"column": c["name"]}, f"Standardize inconsistent categories in '{c['name']}'.")
            elif c.get("missing_count", 0) > 0:
                op = "missing_fill_median" if c["coarse_type"] == "numeric" else "missing_fill_mode"
                _add_proposal(op, {"column": c["name"]}, f"Resolve {c['missing_count']} missing value(s) in '{c['name']}'.")
            elif c.get("invalid_date_count", 0) > 0:
                _add_proposal("type_to_datetime", {"column": c["name"]}, f"Standardize dates in '{c['name']}' ({c['invalid_date_count']} invalid).")
            elif c.get("iqr_outliers", 0) > 0:
                _add_proposal("outliers_handle", {"column": c["name"], "method": "iqr", "action": "cap"}, f"Cap {c['iqr_outliers']} IQR outlier(s) in '{c['name']}'.")
            if len(proposals) >= 5:
                break

    # Optional Gemini rationale polish (strictly read-only; never invents unverified operations)
    assistant_note = (
        f"Prepared {len(proposals)} proposed cleaning operation(s) for your review. "
        "Nothing has been modified yet — preview each proposal and click Approve & Apply to confirm."
        if proposals
        else "No urgent data quality anomalies matched your request in the current working copy. Try specifying a column name or operation."
    )
    if llm_service.is_available and proposals:
        try:
            brief = [{"op": p["op_type"], "summary": p["preview"]["summary"], "affected_rows": p["preview"]["affected_rows"]} for p in proposals]
            llm_msg = llm_service.generate_text(
                f"You are an AI Data Cleaning Assistant. In 2 concise sentences, explain why these proposed operations help answer: '{prompt_clean}'. "
                f"Remind the user to approve before applying. Operations: {json.dumps(brief)}"
            )
            if llm_msg:
                assistant_note = llm_msg
        except Exception:
            pass

    return {
        "prompt": prompt_clean,
        "assistant_note": assistant_note,
        "approval_required": True,
        "proposals": proposals,
    }
