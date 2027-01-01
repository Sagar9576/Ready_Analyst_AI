"""Multi-dataset inspection, relationship detection, safe JOIN/UNION preview & execution."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import math
import pandas as pd

from app.models import Dataset
from app.services.file_processor import load_dataset

VALID_JOIN_TYPES = {"inner", "left", "right", "outer"}
MAX_COMBINED_ROWS = 250_000  # Hard safety guard against accidental Cartesian row explosions
IDENTIFIER_HINTS = ("id", "code", "key", "sku", "email", "customer", "order", "user", "product", "emp", "dept", "region")


def _coarse_dtype(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    return "string"


def _load_ds_df(ds: Dataset) -> pd.DataFrame:
    path = ds.original_path or ds.cleaned_path
    if not path:
        raise ValueError(f"Dataset '{ds.name}' has no readable file path.")
    return load_dataset(path, ds.file_type)


def _json_safe_records(df: pd.DataFrame, limit: int = 20) -> List[Dict[str, Any]]:
    subset = df.head(limit)
    records: List[Dict[str, Any]] = []
    for _, row in subset.iterrows():
        rec: Dict[str, Any] = {}
        for col in subset.columns:
            val = row[col]
            if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
                rec[str(col)] = None
            elif pd.isna(val):
                rec[str(col)] = None
            elif hasattr(val, "isoformat"):
                rec[str(col)] = val.isoformat()
            elif hasattr(val, "item"):
                rec[str(col)] = val.item()
            else:
                rec[str(col)] = val
        records.append(rec)
    return records


def _key_stats(series: pd.Series) -> Dict[str, Any]:
    total = int(len(series))
    missing = int(series.isna().sum())
    non_null = series.dropna()
    unique_count = int(non_null.nunique())
    duplicate_rows = int(len(non_null) - unique_count)
    max_mult = int(non_null.value_counts().iloc[0]) if len(non_null) > 0 else 0
    return {
        "total_rows": total,
        "missing_count": missing,
        "unique_count": unique_count,
        "duplicate_count": duplicate_rows,
        "max_multiplicity": max_mult,
        "is_unique": duplicate_rows == 0 and missing == 0,
    }


def _detect_cardinality(left_stats: Dict[str, Any], right_stats: Dict[str, Any]) -> str:
    left_unique = left_stats["duplicate_count"] == 0
    right_unique = right_stats["duplicate_count"] == 0
    if left_unique and right_unique:
        return "one_to_one"
    if left_unique and not right_unique:
        return "one_to_many"
    if not left_unique and right_unique:
        return "many_to_one"
    return "many_to_many"


def inspect_datasets(datasets: List[Dataset]) -> Dict[str, Any]:
    """Inspect 2+ uploaded datasets for matching columns, join keys, cardinality, duplicates, nulls & union readiness."""
    if len(datasets) < 2:
        raise ValueError("At least two datasets are required for multi-dataset inspection.")

    loaded: List[Tuple[Dataset, pd.DataFrame]] = [(ds, _load_ds_df(ds)) for ds in datasets]

    dataset_profiles = []
    for ds, df in loaded:
        cols_info = []
        for col in df.columns:
            s = df[col]
            ks = _key_stats(s)
            cols_info.append(
                {
                    "name": str(col),
                    "dtype": _coarse_dtype(s),
                    "raw_dtype": str(s.dtype),
                    "missing_count": ks["missing_count"],
                    "unique_count": ks["unique_count"],
                    "duplicate_count": ks["duplicate_count"],
                    "is_identifier_like": any(h in str(col).lower() for h in IDENTIFIER_HINTS),
                }
            )
        dataset_profiles.append(
            {
                "id": ds.id,
                "name": ds.name,
                "original_filename": ds.original_filename,
                "row_count": int(len(df)),
                "column_count": int(len(df.columns)),
                "columns": cols_info,
            }
        )

    # Pairwise relationship & candidate join-key inspection (base = first dataset vs each subsequent dataset)
    base_ds, base_df = loaded[0]
    base_cols_map = {str(c).lower(): str(c) for c in base_df.columns}

    pair_analyses = []
    all_common_col_sets = [set(str(c) for c in df.columns) for _, df in loaded]
    exact_common_all = sorted(set.intersection(*all_common_col_sets)) if all_common_col_sets else []
    union_all_cols = sorted(set.union(*all_common_col_sets)) if all_common_col_sets else []
    schema_similarity_pct = (
        round((len(exact_common_all) / len(union_all_cols)) * 100.0, 1) if union_all_cols else 0.0
    )

    for idx in range(1, len(loaded)):
        other_ds, other_df = loaded[idx]
        other_cols_map = {str(c).lower(): str(c) for c in other_df.columns}

        matching_names = sorted(set(base_cols_map.keys()) & set(other_cols_map.keys()))
        candidate_keys = []

        for lower_name in matching_names:
            l_col = base_cols_map[lower_name]
            r_col = other_cols_map[lower_name]
            l_series = base_df[l_col]
            r_series = other_df[r_col]
            l_type = _coarse_dtype(l_series)
            r_type = _coarse_dtype(r_series)
            types_compatible = l_type == r_type or {l_type, r_type} <= {"numeric", "string"}

            l_stats = _key_stats(l_series)
            r_stats = _key_stats(r_series)
            cardinality = _detect_cardinality(l_stats, r_stats)

            # Compute sample value overlap (normalized as stripped strings for safe comparison)
            l_vals = set(l_series.dropna().astype(str).str.strip().head(5000))
            r_vals = set(r_series.dropna().astype(str).str.strip().head(5000))
            overlap_count = len(l_vals & r_vals)
            denom = max(1, min(len(l_vals), len(r_vals)))
            overlap_pct = round((overlap_count / denom) * 100.0, 1) if (l_vals and r_vals) else 0.0

            warnings: List[str] = []
            if l_type != r_type:
                warnings.append(f"Type mismatch ({l_type} vs {r_type}); values will be normalized as text during join.")
            if l_stats["missing_count"] > 0 or r_stats["missing_count"] > 0:
                warnings.append(
                    f"Missing key values detected (left: {l_stats['missing_count']}, right: {r_stats['missing_count']})."
                )
            if cardinality == "many_to_many":
                warnings.append(
                    f"Many-to-many duplicate keys detected (left duplicates: {l_stats['duplicate_count']}, "
                    f"right duplicates: {r_stats['duplicate_count']}) — joining on this key may multiply rows."
                )
            elif l_stats["duplicate_count"] > 0 or r_stats["duplicate_count"] > 0:
                warnings.append(
                    f"Duplicate keys present ({cardinality.replace('_', '-')}: "
                    f"left dups={l_stats['duplicate_count']}, right dups={r_stats['duplicate_count']})."
                )
            if overlap_count == 0:
                warnings.append("No overlapping key values found between the two datasets (INNER JOIN would return 0 rows).")

            candidate_keys.append(
                {
                    "left_column": l_col,
                    "right_column": r_col,
                    "left_dtype": l_type,
                    "right_dtype": r_type,
                    "types_compatible": types_compatible,
                    "cardinality": cardinality,
                    "overlap_count": overlap_count,
                    "overlap_pct": overlap_pct,
                    "left_duplicates": l_stats["duplicate_count"],
                    "right_duplicates": r_stats["duplicate_count"],
                    "left_missing": l_stats["missing_count"],
                    "right_missing": r_stats["missing_count"],
                    "is_identifier_like": any(h in lower_name for h in IDENTIFIER_HINTS),
                    "warnings": warnings,
                }
            )

        # Sort best join candidates first (identifier-like + high overlap + non-M:N)
        candidate_keys.sort(
            key=lambda k: (
                k["overlap_count"] > 0,
                k["is_identifier_like"],
                k["cardinality"] != "many_to_many",
                k["overlap_pct"],
            ),
            reverse=True,
        )

        pair_warnings: List[str] = []
        if not matching_names:
            pair_warnings.append(
                f"No matching column names found between '{base_ds.name}' and '{other_ds.name}'. "
                "Select join keys manually if they represent the same identifier, or choose Separate Analysis."
            )

        pair_analyses.append(
            {
                "left_dataset_id": base_ds.id,
                "left_dataset_name": base_ds.name,
                "right_dataset_id": other_ds.id,
                "right_dataset_name": other_ds.name,
                "matching_columns": [
                    {"left": base_cols_map[m], "right": other_cols_map[m]} for m in matching_names
                ],
                "candidate_join_keys": candidate_keys,
                "only_in_left": sorted(set(str(c) for c in base_df.columns) - set(base_cols_map[m] for m in matching_names)),
                "only_in_right": sorted(set(str(c) for c in other_df.columns) - set(other_cols_map[m] for m in matching_names)),
                "warnings": pair_warnings,
            }
        )

    union_mismatched = [c for c in union_all_cols if c not in exact_common_all]
    union_recommended = schema_similarity_pct >= 60.0 and len(exact_common_all) >= 2
    union_notes = (
        f"Schemas share {schema_similarity_pct:.1f}% of columns ({len(exact_common_all)} common, "
        f"{len(union_mismatched)} differing). Suitable for vertical UNION/concatenation."
        if union_recommended
        else f"Schemas share {schema_similarity_pct:.1f}% of columns ({len(exact_common_all)} common, "
        f"{len(union_mismatched)} differing). UNION will introduce nulls for non-overlapping columns unless restricted to common columns."
    )

    return {
        "datasets": dataset_profiles,
        "pairs": pair_analyses,
        "has_matching_columns": any(len(p["matching_columns"]) > 0 for p in pair_analyses),
        "union_assessment": {
            "compatible": union_recommended,
            "schema_similarity_pct": schema_similarity_pct,
            "common_columns": exact_common_all,
            "mismatched_columns": union_mismatched,
            "total_rows_if_concatenated": int(sum(len(df) for _, df in loaded)),
            "note": union_notes,
        },
    }


def _safe_merge_pair(
    left_df: pd.DataFrame,
    right_df: pd.DataFrame,
    left_key: str,
    right_key: str,
    join_type: str,
    right_suffix: str,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    jt = join_type.strip().lower()
    if jt not in VALID_JOIN_TYPES:
        raise ValueError(f"Unsupported join_type '{join_type}'. Allowed: {', '.join(sorted(VALID_JOIN_TYPES))}.")
    if left_key not in left_df.columns:
        raise ValueError(f"Left join key '{left_key}' not found in dataset.")
    if right_key not in right_df.columns:
        raise ValueError(f"Right join key '{right_key}' not found in dataset.")

    l_stats = _key_stats(left_df[left_key])
    r_stats = _key_stats(right_df[right_key])
    cardinality = _detect_cardinality(l_stats, r_stats)

    warnings: List[str] = []
    l_type = _coarse_dtype(left_df[left_key])
    r_type = _coarse_dtype(right_df[right_key])

    ldf = left_df.copy()
    rdf = right_df.copy()

    # Align mismatched join key dtypes safely without silently dropping valid rows
    if l_type != r_type:
        warnings.append(
            f"Normalized join key types ({left_key}: {l_type}, {right_key}: {r_type}) to text for safe matching."
        )
        ldf["_ra_join_key"] = ldf[left_key].where(ldf[left_key].notna(), None).map(lambda x: None if x is None else str(x).strip())
        rdf["_ra_join_key"] = rdf[right_key].where(rdf[right_key].notna(), None).map(lambda x: None if x is None else str(x).strip())
        merge_left_on = "_ra_join_key"
        merge_right_on = "_ra_join_key"
    else:
        merge_left_on = left_key
        merge_right_on = right_key

    # Pre-flight row multiplication estimate to prevent memory blowup on M:N joins
    l_counts = ldf[merge_left_on].dropna().value_counts()
    r_counts = rdf[merge_right_on].dropna().value_counts()
    common_keys = l_counts.index.intersection(r_counts.index)
    est_matched = int((l_counts.loc[common_keys] * r_counts.loc[common_keys]).sum()) if len(common_keys) > 0 else 0
    unmatched_left = int(len(ldf) - l_counts.loc[common_keys].sum()) if len(common_keys) > 0 else int(len(ldf))
    unmatched_right = int(len(rdf) - r_counts.loc[common_keys].sum()) if len(common_keys) > 0 else int(len(rdf))

    if jt == "inner":
        est_total = est_matched
    elif jt == "left":
        est_total = est_matched + unmatched_left
    elif jt == "right":
        est_total = est_matched + unmatched_right
    else:
        est_total = est_matched + unmatched_left + unmatched_right

    if est_total > MAX_COMBINED_ROWS:
        raise ValueError(
            f"Join on '{left_key}' = '{right_key}' would produce ~{est_total:,} rows (limit {MAX_COMBINED_ROWS:,}) "
            "due to heavy many-to-many key duplication. Deduplicate keys or choose a unique identifier."
        )

    if l_stats["missing_count"] > 0 or r_stats["missing_count"] > 0:
        warnings.append(
            f"Null join keys detected (left: {l_stats['missing_count']}, right: {r_stats['missing_count']}). "
            "Null keys never match across tables."
        )

    if cardinality == "many_to_many":
        warnings.append(
            f"Many-to-many relationship detected on '{left_key}' ↔ '{right_key}' "
            f"(left duplicates: {l_stats['duplicate_count']}, right duplicates: {r_stats['duplicate_count']}). "
            f"Result rows: {est_total:,} vs input ({len(ldf):,} & {len(rdf):,})."
        )
    elif est_total > max(len(ldf), len(rdf)):
        warnings.append(
            f"Row multiplication occurred ({max(len(ldf), len(rdf)):,} → {est_total:,} rows) due to duplicate keys."
        )

    # Avoid pandas matching NaN == NaN by separating null join keys cleanly
    # (pandas merge matches NaN with NaN by default, which is a classic data corruption bug!)
    ldf_valid = ldf[ldf[merge_left_on].notna()]
    ldf_null = ldf[ldf[merge_left_on].isna()]
    rdf_valid = rdf[rdf[merge_right_on].notna()]
    rdf_null = rdf[rdf[merge_right_on].isna()]

    merged = pd.merge(
        ldf_valid,
        rdf_valid,
        how=jt,
        left_on=merge_left_on,
        right_on=merge_right_on,
        suffixes=("", f"_{right_suffix}"),
    )

    if jt in ("left", "outer") and len(ldf_null) > 0:
        merged = pd.concat([merged, ldf_null], ignore_index=True, sort=False)
    if jt in ("right", "outer") and len(rdf_null) > 0:
        # Align right-side renamed columns for null rows
        renamed_r_null = rdf_null.rename(
            columns={c: f"{c}_{right_suffix}" for c in rdf_null.columns if c in ldf.columns and c != merge_right_on}
        )
        merged = pd.concat([merged, renamed_r_null], ignore_index=True, sort=False)

    if "_ra_join_key" in merged.columns:
        merged = merged.drop(columns=["_ra_join_key"])

    if len(merged) == 0:
        warnings.append("This join returned 0 rows because no key values matched.")

    meta = {
        "left_key": left_key,
        "right_key": right_key,
        "join_type": jt,
        "cardinality": cardinality,
        "left_rows": int(len(left_df)),
        "right_rows": int(len(right_df)),
        "result_rows": int(len(merged)),
        "unmatched_left_rows": unmatched_left,
        "unmatched_right_rows": unmatched_right,
        "left_duplicates": l_stats["duplicate_count"],
        "right_duplicates": r_stats["duplicate_count"],
        "warnings": warnings,
    }
    return merged, meta


def build_combined_dataframe(
    datasets_by_id: Dict[str, Dataset],
    dataset_ids: List[str],
    operation: str,
    join_steps: Optional[List[Dict[str, str]]] = None,
    union_common_only: bool = False,
    add_source_column: bool = True,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Execute a user-confirmed JOIN sequence or UNION/concatenation across 2+ datasets."""
    op = operation.strip().lower()
    if len(dataset_ids) < 2:
        raise ValueError("At least two datasets are required to combine.")

    if op == "union":
        frames = []
        col_sets = []
        for ds_id in dataset_ids:
            ds = datasets_by_id[ds_id]
            df = _load_ds_df(ds)
            col_sets.append(set(df.columns))
            frames.append((ds, df))

        common_cols = sorted(set.intersection(*col_sets)) if col_sets else []
        all_cols = sorted(set.union(*col_sets)) if col_sets else []
        warnings: List[str] = []

        if union_common_only:
            if not common_cols:
                raise ValueError("No common columns exist for common-only UNION. Disable 'common columns only' or choose Separate Analysis.")
            aligned = []
            for ds, df in frames:
                part = df[common_cols].copy()
                if add_source_column:
                    part["_source_dataset"] = ds.name
                aligned.append(part)
            combined = pd.concat(aligned, ignore_index=True)
        else:
            if len(common_cols) < len(all_cols):
                warnings.append(
                    f"Schemas differ ({len(common_cols)} common of {len(all_cols)} total columns); "
                    "non-matching columns are filled with null where absent."
                )
            aligned = []
            for ds, df in frames:
                part = df.copy()
                if add_source_column:
                    part["_source_dataset"] = ds.name
                aligned.append(part)
            combined = pd.concat(aligned, ignore_index=True, sort=False)

        if len(combined) > MAX_COMBINED_ROWS:
            raise ValueError(f"Combined UNION exceeds maximum row limit ({MAX_COMBINED_ROWS:,}).")

        return combined, {
            "operation": "union",
            "union_common_only": union_common_only,
            "add_source_column": add_source_column,
            "result_rows": int(len(combined)),
            "result_columns": [str(c) for c in combined.columns],
            "common_columns_count": len(common_cols),
            "warnings": warnings,
            "step_summaries": [],
        }

    if op == "join":
        if not join_steps or len(join_steps) == 0:
            raise ValueError("Explicit join keys and join type must be selected before joining datasets.")

        base_ds = datasets_by_id[dataset_ids[0]]
        current_df = _load_ds_df(base_ds)
        all_warnings: List[str] = []
        step_summaries: List[Dict[str, Any]] = []

        for idx, step in enumerate(join_steps):
            right_id = step.get("right_dataset_id")
            left_key = (step.get("left_key") or "").strip()
            right_key = (step.get("right_key") or "").strip()
            join_type = (step.get("join_type") or "inner").strip().lower()
            if not right_id or right_id not in datasets_by_id:
                raise ValueError(f"Join step {idx + 1}: invalid right_dataset_id.")
            if not left_key or not right_key:
                raise ValueError(f"Join step {idx + 1}: both left_key and right_key must be explicitly selected.")

            right_ds = datasets_by_id[right_id]
            right_df = _load_ds_df(right_ds)
            suffix = right_ds.name.lower().replace(" ", "_")[:16] or f"ds{idx + 2}"
            current_df, meta = _safe_merge_pair(
                left_df=current_df,
                right_df=right_df,
                left_key=left_key,
                right_key=right_key,
                join_type=join_type,
                right_suffix=suffix,
            )
            meta["left_dataset_id"] = step.get("left_dataset_id") or dataset_ids[0]
            meta["right_dataset_id"] = right_id
            meta["right_dataset_name"] = right_ds.name
            all_warnings.extend(meta["warnings"])
            step_summaries.append(meta)

        return current_df, {
            "operation": "join",
            "result_rows": int(len(current_df)),
            "result_columns": [str(c) for c in current_df.columns],
            "warnings": all_warnings,
            "step_summaries": step_summaries,
        }

    raise ValueError(f"Unsupported combine operation '{operation}'. Choose 'join' or 'union'.")


def preview_combined_datasets(
    datasets_by_id: Dict[str, Dataset],
    dataset_ids: List[str],
    operation: str,
    join_steps: Optional[List[Dict[str, str]]] = None,
    union_common_only: bool = False,
    add_source_column: bool = True,
) -> Dict[str, Any]:
    df, summary = build_combined_dataframe(
        datasets_by_id=datasets_by_id,
        dataset_ids=dataset_ids,
        operation=operation,
        join_steps=join_steps,
        union_common_only=union_common_only,
        add_source_column=add_source_column,
    )
    return {
        **summary,
        "preview_rows": _json_safe_records(df, limit=20),
    }
