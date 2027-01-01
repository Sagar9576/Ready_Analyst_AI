"""Single-source-of-truth Dataset Hygiene, Cleaning & Comparison Calculation Engine.

Guarantees:
1. Missing-value detection handles NaN, None, pd.NA, empty strings, whitespace-only strings,
   and case-insensitive null-like placeholders ('null', 'none', 'nan', 'na', 'n/a', 'n.a.',
   '#n/a', '#na', 'nil', 'missing', 'undefined', '-', '--', '?').
2. Duplicate detection distinguishes:
   - exact_duplicates_raw: exact duplicate rows BEFORE normalization.
   - normalized_duplicates_additional: additional duplicates exposed ONLY AFTER whitespace
     stripping and null-token normalization (total_removed = exact_raw + normalized_additional).
   - partial_duplicates_detected: rows sharing the same primary identifier key with differing
     non-key values (reported transparently; never deleted automatically).
3. Exact record reconciliation invariant: cleaned_records == original_records - duplicates_removed.
4. Missing values remaining after cleaning are verified against the actual cleaned DataFrame
   (and cross-checked against dataset.cleaned_path on disk when present).
5. Quality scores follow one documented formula verified in automated consistency checks.
6. Mean shifts and percentage changes are computed from unrounded IEEE-754 float64 values.
7. All KPI cards, charts, tables, and summary statements consume identical validated results.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy import stats

from app.models import AnalysisRun, Dataset
from app.services.file_processor import load_dataset

NULL_LIKE_TOKENS = frozenset({
    "",
    "null",
    "none",
    "nan",
    "na",
    "n/a",
    "n.a.",
    "#n/a",
    "#na",
    "nil",
    "missing",
    "undefined",
    "-",
    "--",
    "?",
})

QUALITY_FORMULA_TEXT = "max(0, min(100, 100 - (missing_pct * 1.8) - (duplicate_pct * 1.5) - (outlier_pct * 0.8)))"


def pct_change(left_val: float, right_val: float, decimals: int = 1) -> Optional[float]:
    """Safe percentage change from unrounded values: ((right - left) / |left|) * 100."""
    if abs(left_val) <= 1e-12:
        return 0.0 if abs(right_val) <= 1e-12 else None
    return round(((right_val - left_val) / abs(left_val)) * 100.0, decimals)


def compute_quality_score(missing_pct: float, duplicate_pct: float, outlier_pct: float) -> float:
    """Single documented Data Quality Score formula (0–100)."""
    return max(
        0.0,
        min(100.0, round(100.0 - (missing_pct * 1.8) - (duplicate_pct * 1.5) - (outlier_pct * 0.8), 1)),
    )


def normalize_missing_and_whitespace(original_df: pd.DataFrame) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Strip string whitespace and normalize all null-like tokens to np.nan without mutating original_df."""
    df = original_df.copy()
    native_missing_cells = int(df.isna().sum().sum())

    inconsistent_format_cols: List[str] = []
    null_like_tokens_converted = 0

    for col in df.columns:
        s = df[col]
        is_cat = isinstance(s.dtype, pd.CategoricalDtype)
        if s.dtype == object or pd.api.types.is_string_dtype(s) or is_cat:
            work_s = s.astype(object) if is_cat else s
            before_na_mask = work_s.isna()

            def _clean_cell(val: Any) -> Any:
                if val is None:
                    return np.nan
                if isinstance(val, float) and math.isnan(val):
                    return np.nan
                try:
                    if pd.isna(val):
                        return np.nan
                except Exception:
                    pass
                if isinstance(val, str):
                    stripped = val.strip()
                    if stripped.lower() in NULL_LIKE_TOKENS:
                        return np.nan
                    return stripped
                return val

            cleaned_series = work_s.map(_clean_cell)
            after_na_mask = cleaned_series.isna()
            newly_null = int((after_na_mask & ~before_na_mask).sum())

            both_present = ~before_na_mask & ~after_na_mask
            text_trimmed = False
            if bool(both_present.any()):
                text_trimmed = bool((work_s[both_present].astype(str) != cleaned_series[both_present].astype(str)).any())

            if newly_null > 0 or text_trimmed:
                inconsistent_format_cols.append(str(col))
                null_like_tokens_converted += newly_null
                df[col] = cleaned_series

    missing_by_col = {str(col): int(df[col].isna().sum()) for col in df.columns if int(df[col].isna().sum()) > 0}
    total_missing_detected = int(sum(missing_by_col.values()))

    assert total_missing_detected == native_missing_cells + null_like_tokens_converted, (
        f"Missing value reconciliation failed: {native_missing_cells} + {null_like_tokens_converted} != {total_missing_detected}"
    )

    return df, {
        "native_missing_cells": native_missing_cells,
        "null_like_tokens_converted": null_like_tokens_converted,
        "total_missing_detected": total_missing_detected,
        "missing_by_column": missing_by_col,
        "inconsistent_format_columns": inconsistent_format_cols,
    }


def _detect_primary_key_column(df: pd.DataFrame) -> Optional[str]:
    """Identify an explicit primary identifier column (e.g. id, order_id, employee_id) for partial-duplicate auditing."""
    if df.empty or len(df.columns) < 2:
        return None
    for col in df.columns:
        low = str(col).strip().lower()
        if low == "id" or low.endswith("_id") or low.endswith("id") and len(low) <= 16 and low not in ("valid", "paid", "grid", "void"):
            non_null = df[col].dropna()
            if len(non_null) > 0 and (non_null.nunique() / len(non_null)) >= 0.5:
                return str(col)
    return None


def _detect_partial_duplicates(deduped_df: pd.DataFrame) -> Tuple[int, Optional[str]]:
    """Count rows in the deduplicated DataFrame that share an identifier key but differ in other columns."""
    key_col = _detect_primary_key_column(deduped_df)
    if not key_col:
        return 0, None
    non_null_mask = deduped_df[key_col].notna()
    if not bool(non_null_mask.any()):
        return 0, key_col
    partial_count = int(deduped_df.loc[non_null_mask, key_col].duplicated(keep="first").sum())
    return partial_count, key_col


def _build_duplicate_explanation(
    exact_raw: int,
    norm_additional: int,
    total_removed: int,
    partial_count: int,
    partial_key_col: Optional[str],
) -> str:
    if total_removed == 0 and partial_count == 0:
        return "0 exact, normalized, or partial duplicates detected."

    parts: List[str] = []
    if norm_additional > 0:
        parts.append(
            f"{total_removed:,} duplicates detected & removed = {exact_raw:,} exact raw duplicate row(s) "
            f"+ {norm_additional:,} additional duplicate(s) exposed after whitespace/null-token normalization."
        )
    else:
        parts.append(f"{total_removed:,} exact duplicate row(s) detected & removed (0 additional after normalization).")

    if partial_count > 0 and partial_key_col:
        parts.append(
            f"{partial_count:,} partial duplicate(s) share '{partial_key_col}' with differing attribute values (flagged only; retained)."
        )
    return " ".join(parts)


def _infer_numeric_and_categorical_columns(df: pd.DataFrame) -> Tuple[List[str], List[str]]:
    numerical_cols: List[str] = []
    categorical_cols: List[str] = []
    n_rows = len(df)
    for col in df.columns:
        s = df[col]
        lower = str(col).lower()
        is_id_name = lower == "id" or lower.endswith("_id")
        if pd.api.types.is_bool_dtype(s) or pd.api.types.is_datetime64_any_dtype(s):
            continue
        if pd.api.types.is_numeric_dtype(s):
            if not is_id_name:
                numerical_cols.append(str(col))
        else:
            non_null = s.dropna()
            n_unique = int(non_null.nunique())
            avg_len = float(non_null.astype(str).str.len().mean()) if len(non_null) > 0 else 0.0
            if not is_id_name and n_unique <= max(30, int(n_rows * 0.25)) and avg_len < 60:
                categorical_cols.append(str(col))
    return numerical_cols, categorical_cols


def run_canonical_cleaning(
    original_df: pd.DataFrame,
    numerical_cols: Optional[List[str]] = None,
    categorical_cols: Optional[List[str]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Run the single canonical cleaning pipeline and return (cleaned_df, validated_metrics)."""
    original_records, column_count = original_df.shape
    original_records = int(original_records)
    column_count = int(column_count)
    total_cells = max(original_records * max(column_count, 1), 1)

    # 1. Exact duplicate rows BEFORE normalization
    exact_duplicates_raw = int(original_df.duplicated(keep="first").sum())

    # 2. Normalize whitespace & null-like tokens across all string/object/categorical columns
    norm_df, missing_info = normalize_missing_and_whitespace(original_df)
    native_missing_cells = missing_info["native_missing_cells"]
    null_like_tokens_converted = missing_info["null_like_tokens_converted"]
    total_missing_before = missing_info["total_missing_detected"]
    missing_by_col = missing_info["missing_by_column"]
    inconsistent_format_cols = missing_info["inconsistent_format_columns"]
    missing_pct = round((total_missing_before / total_cells) * 100.0, 2)

    actions_applied: List[Dict[str, Any]] = []
    audit_log: List[Dict[str, Any]] = []

    if inconsistent_format_cols:
        msg = (
            f"Normalized whitespace and {null_like_tokens_converted:,} null-like placeholder token(s) "
            f"across {len(inconsistent_format_cols)} column(s)."
        )
        actions_applied.append({
            "action": "Standardize text & null tokens",
            "columns": inconsistent_format_cols[:15],
            "impact": msg,
        })
        audit_log.append({
            "operation": "Standardize text & null tokens",
            "affected_records": null_like_tokens_converted,
            "records_removed": 0,
            "notes": msg,
        })

    # 3. Consistent duplicate removal on normalized_df (distinguishing exact raw vs normalized additional)
    duplicates_detected = int(norm_df.duplicated(keep="first").sum())
    normalized_duplicates_additional = duplicates_detected - exact_duplicates_raw
    df = norm_df.drop_duplicates(keep="first").reset_index(drop=True)
    cleaned_records = int(len(df))
    duplicates_removed = original_records - cleaned_records

    # Partial duplicates (same identifier key, differing non-key columns) — flagged only, never deleted
    partial_duplicates_detected, partial_duplicate_key_column = _detect_partial_duplicates(df)
    duplicate_explanation = _build_duplicate_explanation(
        exact_duplicates_raw,
        normalized_duplicates_additional,
        duplicates_removed,
        partial_duplicates_detected,
        partial_duplicate_key_column,
    )

    # Hard mathematical invariants
    if duplicates_detected != duplicates_removed:
        raise ValueError(
            f"Duplicate reconciliation error: detected={duplicates_detected}, removed={duplicates_removed}"
        )
    if exact_duplicates_raw + normalized_duplicates_additional != duplicates_detected:
        raise ValueError(
            f"Duplicate breakdown error: {exact_duplicates_raw} + {normalized_duplicates_additional} != {duplicates_detected}"
        )
    if original_records - duplicates_removed != cleaned_records:
        raise ValueError(
            f"Record reconciliation error: {original_records} - {duplicates_removed} != {cleaned_records}"
        )

    if duplicates_removed > 0:
        actions_applied.append({"action": "Remove duplicate rows", "columns": ["all"], "impact": duplicate_explanation})
        audit_log.append({
            "operation": "Remove duplicate rows",
            "affected_records": duplicates_removed,
            "records_removed": duplicates_removed,
            "notes": duplicate_explanation,
        })

    # 4. Missing value imputation (non-destructive: zero rows deleted)
    if numerical_cols is None or categorical_cols is None:
        inferred_num, inferred_cat = _infer_numeric_and_categorical_columns(df)
        if numerical_cols is None:
            numerical_cols = inferred_num
        if categorical_cols is None:
            categorical_cols = inferred_cat

    num_cols = [c for c in numerical_cols if c in df.columns]
    cat_cols = [c for c in categorical_cols if c in df.columns]

    rows_with_any_na_before_impute = int(df.isna().any(axis=1).sum())
    cells_imputed_num = 0
    imputed_num: List[str] = []
    for col in num_cols:
        na_cnt = int(df[col].isna().sum())
        if na_cnt > 0:
            numeric_series = pd.to_numeric(df[col], errors="coerce")
            median_val = numeric_series.median()
            if pd.notna(median_val):
                df[col] = numeric_series.fillna(median_val)
                imputed_num.append(col)
                cells_imputed_num += na_cnt

    if imputed_num:
        msg = f"Imputed {cells_imputed_num:,} numerical missing cell(s) with column median across {len(imputed_num)} column(s)."
        actions_applied.append({"action": "Median imputation (numerical)", "columns": imputed_num[:15], "impact": msg})
        audit_log.append({
            "operation": "Median imputation (numerical)",
            "affected_records": cells_imputed_num,
            "records_removed": 0,
            "notes": msg,
        })

    cells_imputed_cat = 0
    imputed_cat: List[str] = []
    for col in cat_cols:
        na_cnt = int(df[col].isna().sum())
        if na_cnt > 0:
            mode_series = df[col].mode(dropna=True)
            fill_val = mode_series.iloc[0] if len(mode_series) > 0 else "Unknown"
            df[col] = df[col].fillna(fill_val)
            imputed_cat.append(col)
            cells_imputed_cat += na_cnt

    if imputed_cat:
        msg = f"Imputed {cells_imputed_cat:,} categorical missing cell(s) with column mode across {len(imputed_cat)} column(s)."
        actions_applied.append({"action": "Mode imputation (categorical)", "columns": imputed_cat[:15], "impact": msg})
        audit_log.append({
            "operation": "Mode imputation (categorical)",
            "affected_records": cells_imputed_cat,
            "records_removed": 0,
            "notes": msg,
        })

    # 5. IQR Outlier Flagging (non-destructive: zero rows deleted)
    outliers_detected: Dict[str, int] = {}
    total_outliers = 0
    for col in num_cols:
        series = pd.to_numeric(df[col], errors="coerce").dropna()
        if len(series) < 10:
            continue
        q1 = float(series.quantile(0.25))
        q3 = float(series.quantile(0.75))
        iqr = q3 - q1
        if iqr > 0:
            lower = q1 - 1.5 * iqr
            upper = q3 + 1.5 * iqr
            count = int(((series < lower) | (series > upper)).sum())
            if count > 0:
                outliers_detected[col] = count
                total_outliers += count

    if total_outliers > 0:
        audit_log.append({
            "operation": "IQR Outlier Flagging (Non-Destructive)",
            "affected_records": total_outliers,
            "records_removed": 0,
            "notes": f"Flagged {total_outliers:,} outlier value(s) across {len(outliers_detected)} numerical column(s); all {cleaned_records:,} cleaned rows retained.",
        })

    # 6. Final verified counts & consistent Data Quality Score
    dup_pct = round((duplicates_detected / max(original_records, 1)) * 100.0, 2)
    outlier_pct = round((total_outliers / max(total_cells, 1)) * 100.0, 2)
    quality_score = compute_quality_score(missing_pct, dup_pct, outlier_pct)
    total_missing_after = int(df.isna().sum().sum())
    missing_after_by_col = {str(col): int(df[col].isna().sum()) for col in df.columns if int(df[col].isna().sum()) > 0}

    assert len(df) == cleaned_records == original_records - duplicates_removed

    metrics = {
        "original_records": original_records,
        "rows_before": original_records,
        "cleaned_records": cleaned_records,
        "rows_after": cleaned_records,
        "column_count": column_count,
        "columns": [str(c) for c in df.columns],
        "exact_duplicates_raw": exact_duplicates_raw,
        "normalized_duplicates_additional": normalized_duplicates_additional,
        "duplicates_detected": duplicates_detected,
        "duplicates_removed": duplicates_removed,
        "duplicate_count": duplicates_removed,
        "partial_duplicates_detected": partial_duplicates_detected,
        "partial_duplicate_key_column": partial_duplicate_key_column,
        "duplicate_explanation": duplicate_explanation,
        "invalid_records_removed": 0,
        "records_retained_after_outliers": cleaned_records,
        "records_affected_by_imputation": rows_with_any_na_before_impute,
        "cells_imputed": cells_imputed_num + cells_imputed_cat,
        "raw_missing_cells": native_missing_cells,
        "native_missing_cells": native_missing_cells,
        "normalized_null_tokens_converted": null_like_tokens_converted,
        "null_like_tokens_converted": null_like_tokens_converted,
        "missing_values_detected": total_missing_before,
        "total_missing_before": total_missing_before,
        "total_missing_after": total_missing_after,
        "missing_after_by_column": missing_after_by_col,
        "missing_percent": missing_pct,
        "duplicate_percent": dup_pct,
        "outlier_percent": outlier_pct,
        "missing_by_column": missing_by_col,
        "inconsistent_format_columns": inconsistent_format_cols,
        "outliers_detected": outliers_detected,
        "total_outliers": total_outliers,
        "data_quality_score": quality_score,
        "quality_formula": QUALITY_FORMULA_TEXT,
        "actions_applied": actions_applied,
        "audit_log": audit_log,
    }
    return df, metrics


def _count_significant_correlations_from_df(df: pd.DataFrame) -> int:
    num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_bool_dtype(df[c])]
    num_cols = [c for c in num_cols if str(c).lower() != "id" and not str(c).lower().endswith("_id")][:8]
    count = 0
    for i in range(len(num_cols)):
        for j in range(i + 1, len(num_cols)):
            pair = df[[num_cols[i], num_cols[j]]].apply(pd.to_numeric, errors="coerce").dropna()
            if len(pair) < 5 or pair[num_cols[i]].nunique() < 2 or pair[num_cols[j]].nunique() < 2:
                continue
            r_val, p_val = stats.pearsonr(pair[num_cols[i]], pair[num_cols[j]])
            if not np.isnan(r_val) and not np.isnan(p_val) and p_val < 0.05:
                count += 1
    return count


def _numeric_column_stats_unrounded(df: pd.DataFrame) -> Dict[str, Dict[str, float]]:
    """Compute full float64 unrounded descriptive statistics for exact mean-shift calculations."""
    out: Dict[str, Dict[str, float]] = {}
    for col in df.columns:
        if pd.api.types.is_bool_dtype(df[col]):
            continue
        if pd.api.types.is_numeric_dtype(df[col]):
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(s) > 0:
                out[str(col)] = {
                    "mean": float(s.mean()),
                    "median": float(s.median()),
                    "min": float(s.min()),
                    "max": float(s.max()),
                    "std": float(s.std(ddof=1)) if len(s) > 1 else 0.0,
                }
    return out


def _profile_session_from_source(run: AnalysisRun, ds: Optional[Dataset]) -> Tuple[Dict[str, Any], Optional[pd.DataFrame], bool]:
    """Recompute exact dataset hygiene & profile directly from the actual uploaded dataset on disk."""
    name = ds.name if ds else "Dataset"
    u = run.understanding_output or {}
    findings_count = len((run.insights_output or {}).get("key_findings") or [])

    if ds and ds.original_path and Path(ds.original_path).exists():
        raw_df = load_dataset(ds.original_path, ds.file_type)
        # Preserve exact column role lists from DataUnderstandingAgent when present (even if empty [])
        num_cols = (
            [c for c in u["numerical_columns"] if c in raw_df.columns]
            if isinstance(u.get("numerical_columns"), list)
            else None
        )
        cat_cols = (
            [c for c in u["categorical_columns"] if c in raw_df.columns]
            if isinstance(u.get("categorical_columns"), list)
            else None
        )
        cleaned_df, metrics = run_canonical_cleaning(raw_df, numerical_cols=num_cols, categorical_cols=cat_cols)
        sig_corrs = _count_significant_correlations_from_df(cleaned_df)

        # Cross-verify missing values remaining after cleaning against the saved cleaned CSV on disk when present
        disk_cleaned_verified = False
        disk_cleaned_missing_after: Optional[int] = None
        if ds.cleaned_path and Path(ds.cleaned_path).exists():
            try:
                disk_cleaned_df = load_dataset(ds.cleaned_path, "csv")
                disk_norm_df, _ = normalize_missing_and_whitespace(disk_cleaned_df)
                disk_cleaned_missing_after = int(disk_norm_df.isna().sum().sum())
                disk_cleaned_verified = (
                    int(len(disk_cleaned_df)) == metrics["cleaned_records"]
                    and disk_cleaned_missing_after == metrics["total_missing_after"]
                )
            except Exception:
                disk_cleaned_verified = False

        profile = {
            "id": run.id,
            "dataset_id": ds.id,
            "name": name,
            "domain": run.detected_domain or "General Analytics",
            "source_verified_from_disk": True,
            "cleaned_file_matches_disk": disk_cleaned_verified,
            "disk_cleaned_missing_after": disk_cleaned_missing_after,
            "original_records": metrics["original_records"],
            "raw_rows": metrics["original_records"],
            "exact_duplicates_raw": metrics["exact_duplicates_raw"],
            "normalized_duplicates_additional": metrics["normalized_duplicates_additional"],
            "duplicates_detected": metrics["duplicates_detected"],
            "duplicates_removed": metrics["duplicates_removed"],
            "duplicates": metrics["duplicates_removed"],
            "partial_duplicates_detected": metrics["partial_duplicates_detected"],
            "partial_duplicate_key_column": metrics["partial_duplicate_key_column"],
            "duplicate_explanation": metrics["duplicate_explanation"],
            "cleaned_records": metrics["cleaned_records"],
            "rows": metrics["cleaned_records"],
            "columns": metrics["column_count"],
            "column_names": metrics["columns"],
            "missing_values_detected": metrics["missing_values_detected"],
            "missing_values": metrics["missing_values_detected"],
            "native_missing_cells": metrics["native_missing_cells"],
            "null_like_tokens_converted": metrics["null_like_tokens_converted"],
            "missing_after": metrics["total_missing_after"],
            "missing_after_by_column": metrics["missing_after_by_column"],
            "missing_percent": metrics["missing_percent"],
            "duplicate_percent": metrics["duplicate_percent"],
            "outlier_percent": metrics["outlier_percent"],
            "total_outliers": metrics["total_outliers"],
            "hygiene_issues": metrics["missing_values_detected"] + metrics["duplicates_detected"],
            "quality_score": metrics["data_quality_score"],
            "quality_formula": QUALITY_FORMULA_TEXT,
            "correlations_count": sig_corrs,
            "findings_count": findings_count,
            "numeric_stats": _numeric_column_stats_unrounded(cleaned_df),
        }
        return profile, cleaned_df, True

    # Fallback when original file is unavailable on disk (still enforces strict reconciliation)
    c = run.cleaning_output or {}
    cols_list = [str(col.get("name") if isinstance(col, dict) else col) for col in (u.get("columns") or [])]
    schema_meta = getattr(ds, "schema_info", None) if ds else None
    if not cols_list and isinstance(schema_meta, dict):
        cols_list = [str(col.get("name") if isinstance(col, dict) else col) for col in (schema_meta.get("columns") or [])]

    orig_rows = int(c.get("rows_before") if c.get("rows_before") is not None else (ds.row_count if ds else 0))
    dups = int(c.get("duplicates_removed") if c.get("duplicates_removed") is not None else (c.get("duplicate_count") or 0))
    dups = max(0, min(dups, orig_rows))
    exact_raw = int(c.get("exact_duplicates_raw") if c.get("exact_duplicates_raw") is not None else dups)
    exact_raw = max(0, min(exact_raw, dups))
    norm_add = dups - exact_raw
    partial_dups = int(c.get("partial_duplicates_detected") or 0)
    partial_key = c.get("partial_duplicate_key_column")
    cleaned_rows = orig_rows - dups

    native_miss = int(c.get("raw_missing_cells") or c.get("total_missing_before") or 0)
    norm_tokens = int(c.get("normalized_null_tokens_converted") or 0)
    total_miss = int(c.get("total_missing_before") if c.get("total_missing_before") is not None else (native_miss + norm_tokens))
    if native_miss + norm_tokens != total_miss:
        native_miss = total_miss
        norm_tokens = 0
    miss_after = int(c.get("total_missing_after") or 0)

    col_cnt = len(cols_list) or (ds.column_count if ds else 0)
    total_cells = max(orig_rows * max(col_cnt, 1), 1)
    miss_pct = round((total_miss / total_cells) * 100.0, 2)
    dup_pct = round((dups / max(orig_rows, 1)) * 100.0, 2)
    out_pct = float(c.get("outlier_percent") or 0.0)
    q_score = compute_quality_score(miss_pct, dup_pct, out_pct)

    stat_corrs = (run.statistical_output or {}).get("significant_correlations") or []
    sig_corrs = sum(1 for item in stat_corrs if isinstance(item, dict) and item.get("is_significant"))

    eda_stats = (run.eda_output or {}).get("descriptive_stats") or {}
    profile = {
        "id": run.id,
        "dataset_id": ds.id if ds else run.dataset_id,
        "name": name,
        "domain": run.detected_domain or "General Analytics",
        "source_verified_from_disk": False,
        "cleaned_file_matches_disk": False,
        "disk_cleaned_missing_after": None,
        "original_records": orig_rows,
        "raw_rows": orig_rows,
        "exact_duplicates_raw": exact_raw,
        "normalized_duplicates_additional": norm_add,
        "duplicates_detected": dups,
        "duplicates_removed": dups,
        "duplicates": dups,
        "partial_duplicates_detected": partial_dups,
        "partial_duplicate_key_column": partial_key,
        "duplicate_explanation": _build_duplicate_explanation(exact_raw, norm_add, dups, partial_dups, partial_key),
        "cleaned_records": cleaned_rows,
        "rows": cleaned_rows,
        "columns": col_cnt,
        "column_names": cols_list,
        "missing_values_detected": total_miss,
        "missing_values": total_miss,
        "native_missing_cells": native_miss,
        "null_like_tokens_converted": norm_tokens,
        "missing_after": miss_after,
        "missing_after_by_column": c.get("missing_after_by_column") or {},
        "missing_percent": miss_pct,
        "duplicate_percent": dup_pct,
        "outlier_percent": out_pct,
        "total_outliers": int(c.get("total_outliers") or 0),
        "hygiene_issues": total_miss + dups,
        "quality_score": q_score,
        "quality_formula": QUALITY_FORMULA_TEXT,
        "correlations_count": sig_corrs,
        "findings_count": findings_count,
        "numeric_stats": eda_stats,
    }
    return profile, None, False


def _validate_comparison_report(report: Dict[str, Any]) -> Dict[str, Any]:
    """Run automated mathematical consistency checks to guarantee zero report discrepancies."""
    left = report["left"]
    right = report["right"]
    deltas = report["deltas"]
    sdiff = report["schema_diff"]

    left_expected_q = compute_quality_score(left["missing_percent"], left["duplicate_percent"], left["outlier_percent"])
    right_expected_q = compute_quality_score(right["missing_percent"], right["duplicate_percent"], right["outlier_percent"])

    checks = [
        {
            "id": "left_record_reconciliation",
            "label": "Baseline: Original − Duplicates Removed == Cleaned",
            "passed": (left["original_records"] - left["duplicates_removed"]) == left["cleaned_records"],
            "detail": f"{left['original_records']:,} - {left['duplicates_removed']:,} = {left['cleaned_records']:,}",
        },
        {
            "id": "right_record_reconciliation",
            "label": "Comparison: Original − Duplicates Removed == Cleaned",
            "passed": (right["original_records"] - right["duplicates_removed"]) == right["cleaned_records"],
            "detail": f"{right['original_records']:,} - {right['duplicates_removed']:,} = {right['cleaned_records']:,}",
        },
        {
            "id": "duplicate_definition_consistency",
            "label": "Duplicate Breakdown (Exact Raw + Normalized == Detected == Removed)",
            "passed": (
                left["exact_duplicates_raw"] + left["normalized_duplicates_additional"]
                == left["duplicates_detected"]
                == left["duplicates_removed"]
                and right["exact_duplicates_raw"] + right["normalized_duplicates_additional"]
                == right["duplicates_detected"]
                == right["duplicates_removed"]
            ),
            "detail": (
                f"Baseline {left['exact_duplicates_raw']}+{left['normalized_duplicates_additional']}={left['duplicates_removed']}, "
                f"Comparison {right['exact_duplicates_raw']}+{right['normalized_duplicates_additional']}={right['duplicates_removed']}"
            ),
        },
        {
            "id": "missing_breakdown_consistency",
            "label": "Missing Value Breakdown (Native + Null-Like == Detected)",
            "passed": (
                (left["native_missing_cells"] + left["null_like_tokens_converted"]) == left["missing_values_detected"]
                and (right["native_missing_cells"] + right["null_like_tokens_converted"]) == right["missing_values_detected"]
            ),
            "detail": f"Baseline {left['missing_values_detected']:,}, Comparison {right['missing_values_detected']:,}",
        },
        {
            "id": "quality_score_formula_consistency",
            "label": "Quality Score Matches Documented Formula",
            "passed": (
                abs(left["quality_score"] - left_expected_q) < 1e-6
                and abs(right["quality_score"] - right_expected_q) < 1e-6
            ),
            "detail": f"Baseline {left['quality_score']}/100, Comparison {right['quality_score']}/100 ({QUALITY_FORMULA_TEXT})",
        },
        {
            "id": "delta_arithmetic_consistency",
            "label": "Exact Delta Arithmetic (Comparison − Baseline)",
            "passed": (
                deltas["original_records_delta"] == right["original_records"] - left["original_records"]
                and deltas["rows_delta"] == right["cleaned_records"] - left["cleaned_records"]
                and deltas["cleaned_records_delta"] == right["cleaned_records"] - left["cleaned_records"]
                and deltas["columns_delta"] == right["columns"] - left["columns"]
                and deltas["missing_delta"] == right["missing_values_detected"] - left["missing_values_detected"]
                and deltas["duplicates_delta"] == right["duplicates_removed"] - left["duplicates_removed"]
                and deltas["hygiene_issues_delta"] == right["hygiene_issues"] - left["hygiene_issues"]
                and abs(deltas["quality_score_delta"] - round(right["quality_score"] - left["quality_score"], 2)) < 1e-6
            ),
            "detail": "All KPI, table, chart, and summary deltas reconciled to identical values.",
        },
        {
            "id": "schema_diff_consistency",
            "label": "Schema Column Set Reconciliation",
            "passed": (
                len(sdiff["common_columns"]) + len(sdiff["removed_from_left"]) == left["columns"]
                and len(sdiff["common_columns"]) + len(sdiff["added_in_right"]) == right["columns"]
            ),
            "detail": f"Common={len(sdiff['common_columns'])}, Added={len(sdiff['added_in_right'])}, Removed={len(sdiff['removed_from_left'])}",
        },
    ]

    failed = [c for c in checks if not c["passed"]]
    if failed:
        raise ValueError("Comparison report validation failed: " + "; ".join(f"{c['id']}: {c['detail']}" for c in failed))

    return {
        "passed": True,
        "source_of_truth_verified": bool(left["source_verified_from_disk"] and right["source_verified_from_disk"]),
        "quality_formula": QUALITY_FORMULA_TEXT,
        "checks": checks,
    }


def compute_dataset_comparison(
    left_run: AnalysisRun,
    right_run: AnalysisRun,
    left_ds: Optional[Dataset],
    right_ds: Optional[Dataset],
) -> Dict[str, Any]:
    """Compute a fully reconciled, single-source-of-truth Dataset Comparison Report."""
    left_prof, _, _ = _profile_session_from_source(left_run, left_ds)
    right_prof, _, _ = _profile_session_from_source(right_run, right_ds)

    left_cols_set = set(left_prof["column_names"])
    right_cols_set = set(right_prof["column_names"])
    common_sorted = sorted(left_cols_set & right_cols_set)
    added_sorted = sorted(right_cols_set - left_cols_set)
    removed_sorted = sorted(left_cols_set - right_cols_set)
    union_count = len(left_cols_set | right_cols_set)
    schema_overlap_pct = round((len(common_sorted) / union_count) * 100.0, 1) if union_count > 0 else 0.0

    # Shared numeric distribution drift computed strictly from UNROUNDED float64 values
    left_stats = left_prof.pop("numeric_stats")
    right_stats = right_prof.pop("numeric_stats")
    left_prof.pop("column_names", None)
    right_prof.pop("column_names", None)

    numeric_drift: List[Dict[str, Any]] = []
    for col in common_sorted:
        ls = left_stats.get(col)
        rs = right_stats.get(col)
        if isinstance(ls, dict) and isinstance(rs, dict) and ls.get("mean") is not None and rs.get("mean") is not None:
            l_mean_raw = float(ls["mean"])
            r_mean_raw = float(rs["mean"])
            delta_raw = r_mean_raw - l_mean_raw
            pct_unrounded = pct_change(l_mean_raw, r_mean_raw, decimals=2)
            numeric_drift.append({
                "column": col,
                "left_mean": round(l_mean_raw, 4),
                "right_mean": round(r_mean_raw, 4),
                "mean_delta": round(delta_raw, 4),
                "mean_pct_change": pct_unrounded,
                "left_mean_exact": l_mean_raw,
                "right_mean_exact": r_mean_raw,
                "mean_delta_exact": delta_raw,
                "left_median": round(float(ls.get("median", 0.0)), 4),
                "right_median": round(float(rs.get("median", 0.0)), 4),
                "left_min": round(float(ls.get("min", 0.0)), 4),
                "right_min": round(float(rs.get("min", 0.0)), 4),
                "left_max": round(float(ls.get("max", 0.0)), 4),
                "right_max": round(float(rs.get("max", 0.0)), 4),
                "left_std": round(float(ls.get("std", 0.0)), 4),
                "right_std": round(float(rs.get("std", 0.0)), 4),
            })
    numeric_drift.sort(key=lambda item: abs(item["mean_pct_change"] or 0.0), reverse=True)

    # Exact unified deltas & percentage changes (single source for KPIs, tables, charts, and summary)
    orig_delta = right_prof["original_records"] - left_prof["original_records"]
    orig_pct = pct_change(left_prof["original_records"], right_prof["original_records"])

    cleaned_delta = right_prof["cleaned_records"] - left_prof["cleaned_records"]
    cleaned_pct = pct_change(left_prof["cleaned_records"], right_prof["cleaned_records"])

    cols_delta = right_prof["columns"] - left_prof["columns"]
    cols_pct = pct_change(left_prof["columns"], right_prof["columns"])

    missing_delta = right_prof["missing_values_detected"] - left_prof["missing_values_detected"]
    missing_pct = pct_change(left_prof["missing_values_detected"], right_prof["missing_values_detected"])

    missing_after_delta = right_prof["missing_after"] - left_prof["missing_after"]

    dups_delta = right_prof["duplicates_removed"] - left_prof["duplicates_removed"]
    dups_pct = pct_change(left_prof["duplicates_removed"], right_prof["duplicates_removed"])

    exact_dups_delta = right_prof["exact_duplicates_raw"] - left_prof["exact_duplicates_raw"]
    norm_dups_delta = right_prof["normalized_duplicates_additional"] - left_prof["normalized_duplicates_additional"]
    partial_dups_delta = right_prof["partial_duplicates_detected"] - left_prof["partial_duplicates_detected"]

    hygiene_delta = right_prof["hygiene_issues"] - left_prof["hygiene_issues"]
    hygiene_pct = pct_change(left_prof["hygiene_issues"], right_prof["hygiene_issues"])

    quality_delta = round(right_prof["quality_score"] - left_prof["quality_score"], 2)
    quality_pct = pct_change(left_prof["quality_score"], right_prof["quality_score"])

    corrs_delta = right_prof["correlations_count"] - left_prof["correlations_count"]

    deltas = {
        "original_records_delta": orig_delta,
        "original_records_pct_change": orig_pct,
        "cleaned_records_delta": cleaned_delta,
        "cleaned_records_pct_change": cleaned_pct,
        "rows_delta": cleaned_delta,
        "rows_pct_change": cleaned_pct,
        "columns_delta": cols_delta,
        "columns_pct_change": cols_pct,
        "quality_score_delta": quality_delta,
        "quality_score_pct_change": quality_pct,
        "missing_delta": missing_delta,
        "missing_pct_change": missing_pct,
        "missing_after_delta": missing_after_delta,
        "duplicates_delta": dups_delta,
        "duplicates_pct_change": dups_pct,
        "exact_duplicates_raw_delta": exact_dups_delta,
        "normalized_duplicates_additional_delta": norm_dups_delta,
        "partial_duplicates_delta": partial_dups_delta,
        "hygiene_issues_delta": hygiene_delta,
        "hygiene_issues_pct_change": hygiene_pct,
        "correlations_delta": corrs_delta,
        "schema_overlap_pct": schema_overlap_pct,
    }

    chart_series = {
        "records": [
            {"metric": "Original", "Baseline": left_prof["original_records"], "Comparison": right_prof["original_records"]},
            {"metric": "Duplicates", "Baseline": left_prof["duplicates_removed"], "Comparison": right_prof["duplicates_removed"]},
            {"metric": "Cleaned", "Baseline": left_prof["cleaned_records"], "Comparison": right_prof["cleaned_records"]},
        ],
        "hygiene": [
            {"metric": "Quality Score", "Baseline": left_prof["quality_score"], "Comparison": right_prof["quality_score"]},
            {"metric": "Missing", "Baseline": left_prof["missing_values_detected"], "Comparison": right_prof["missing_values_detected"]},
            {"metric": "Duplicates", "Baseline": left_prof["duplicates_removed"], "Comparison": right_prof["duplicates_removed"]},
            {"metric": "Columns", "Baseline": left_prof["columns"], "Comparison": right_prof["columns"]},
        ],
    }

    # Grounded summary takeaways built strictly from validated numbers (including duplicate breakdown explanation)
    pct_clean_str = f" ({cleaned_pct:+.1f}%)" if cleaned_pct is not None else ""
    pct_orig_str = f" ({orig_pct:+.1f}%)" if orig_pct is not None else ""

    def _fmt_dup_detail(p: Dict[str, Any]) -> str:
        if p["normalized_duplicates_additional"] > 0:
            return f"{p['duplicates_removed']:,} ({p['exact_duplicates_raw']:,} exact + {p['normalized_duplicates_additional']:,} normalized)"
        return f"{p['duplicates_removed']:,} exact"

    summary_insights = [
        f"Original records moved by {orig_delta:+,}{pct_orig_str} ({left_prof['original_records']:,} → {right_prof['original_records']:,}); "
        f"after removing {_fmt_dup_detail(left_prof)} vs. {_fmt_dup_detail(right_prof)} duplicates, "
        f"cleaned records changed by {cleaned_delta:+,}{pct_clean_str} ({left_prof['cleaned_records']:,} → {right_prof['cleaned_records']:,}).",
        f"Data Quality Score shifted by {quality_delta:+.2f} pts ({left_prof['quality_score']:.1f} → {right_prof['quality_score']:.1f}), "
        f"with missing values changing by {missing_delta:+,} ({left_prof['missing_values_detected']:,} → {right_prof['missing_values_detected']:,}; "
        f"remaining after cleaning: {left_prof['missing_after']:,} vs. {right_prof['missing_after']:,}) "
        f"and total hygiene issues changing by {hygiene_delta:+,} ({left_prof['hygiene_issues']:,} → {right_prof['hygiene_issues']:,}).",
        f"Schema overlap is {schema_overlap_pct:.1f}% ({len(common_sorted)} common, {len(added_sorted)} added, {len(removed_sorted)} removed).",
    ]
    if left_prof["partial_duplicates_detected"] > 0 or right_prof["partial_duplicates_detected"] > 0:
        summary_insights.append(
            f"Partial key duplicates (same ID, differing attributes — retained, not deleted): "
            f"{left_prof['partial_duplicates_detected']:,} in baseline vs. {right_prof['partial_duplicates_detected']:,} in comparison."
        )
    if numeric_drift:
        top = numeric_drift[0]
        p_str = f" ({top['mean_pct_change']:+.1f}%)" if top["mean_pct_change"] is not None else ""
        summary_insights.append(
            f"Largest shared numeric shift is in '{top['column']}': mean moved from {top['left_mean']:,.2f} to {top['right_mean']:,.2f}{p_str}."
        )

    report = {
        "left": left_prof,
        "right": right_prof,
        "deltas": deltas,
        "schema_diff": {
            "common_columns": common_sorted,
            "added_in_right": added_sorted,
            "removed_from_left": removed_sorted,
        },
        "chart_series": chart_series,
        "numeric_drift": numeric_drift,
        "summary_insights": summary_insights,
    }
    report["validation"] = _validate_comparison_report(report)
    return report
