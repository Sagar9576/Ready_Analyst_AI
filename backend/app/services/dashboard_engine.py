"""Server-side filtering, aggregation, drill-down, bounded LRU dataset caching, and visual data engine."""

from __future__ import annotations

import io
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from app.models import Dataset
from app.security import neutralize_formula_cell
from app.services.file_processor import load_dataset, safe_to_python

WEEKDAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
QUARTER_ORDER = ["Q1", "Q2", "Q3", "Q4"]

MAX_CACHED_DATASETS = 8
MAX_CACHE_BYTES = 64 * 1024 * 1024  # 64 MB hard memory ceiling
CACHE_TTL_SECONDS = 600.0  # 10 minutes


@dataclass
class _CachedDatasetEntry:
    user_id: str
    dataset_id: str
    path_str: str
    mtime_ns: int
    file_size: int
    memory_bytes: int
    cached_at: float
    df: pd.DataFrame
    meta: Dict[str, Any]


class _BoundedDatasetCache:
    """Thread-safe, user-isolated, memory-bounded LRU DataFrame + metadata cache."""

    def __init__(self, max_entries: int = MAX_CACHED_DATASETS, max_bytes: int = MAX_CACHE_BYTES, ttl_seconds: float = CACHE_TTL_SECONDS):
        self._lock = threading.RLock()
        self._entries: "OrderedDict[Tuple[str, str], _CachedDatasetEntry]" = OrderedDict()
        self._max_entries = max_entries
        self._max_bytes = max_bytes
        self._ttl = ttl_seconds
        self._total_bytes = 0
        self.hits = 0
        self.misses = 0

    def _evict_key_unlocked(self, key: Tuple[str, str]) -> None:
        entry = self._entries.pop(key, None)
        if entry is not None:
            self._total_bytes = max(0, self._total_bytes - entry.memory_bytes)

    def _evict_expired_unlocked(self, now: float) -> None:
        expired = [k for k, e in self._entries.items() if (now - e.cached_at) > self._ttl]
        for k in expired:
            self._evict_key_unlocked(k)

    def get(self, user_id: str, dataset_id: str, path_str: str, mtime_ns: int, file_size: int) -> Optional[_CachedDatasetEntry]:
        key = (user_id, dataset_id)
        now = time.monotonic()
        with self._lock:
            self._evict_expired_unlocked(now)
            entry = self._entries.get(key)
            if entry is None:
                self.misses += 1
                return None
            if entry.path_str != path_str or entry.mtime_ns != mtime_ns or entry.file_size != file_size:
                self._evict_key_unlocked(key)
                self.misses += 1
                return None
            self._entries.move_to_end(key)
            self.hits += 1
            return entry

    def put(self, entry: _CachedDatasetEntry) -> None:
        # Skip caching single frames larger than half the total cache budget
        if entry.memory_bytes > self._max_bytes // 2:
            return
        key = (entry.user_id, entry.dataset_id)
        now = time.monotonic()
        with self._lock:
            self._evict_expired_unlocked(now)
            if key in self._entries:
                self._evict_key_unlocked(key)
            while self._entries and (
                len(self._entries) >= self._max_entries or (self._total_bytes + entry.memory_bytes) > self._max_bytes
            ):
                oldest_key = next(iter(self._entries))
                self._evict_key_unlocked(oldest_key)
            self._entries[key] = entry
            self._total_bytes += entry.memory_bytes

    def invalidate(self, dataset_id: str) -> int:
        removed = 0
        with self._lock:
            keys = [k for k in self._entries if k[1] == dataset_id]
            for k in keys:
                self._evict_key_unlocked(k)
                removed += 1
        return removed

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._total_bytes = 0
            self.hits = 0
            self.misses = 0

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "entries": len(self._entries),
                "memory_bytes": self._total_bytes,
                "hits": self.hits,
                "misses": self.misses,
            }


_DF_CACHE = _BoundedDatasetCache()


def invalidate_dataset_cache(dataset_id: str) -> int:
    """Explicitly invalidate any cached DataFrame & metadata for a dataset."""
    return _DF_CACHE.invalidate(dataset_id)


def clear_dataset_cache() -> None:
    _DF_CACHE.clear()


def get_dataset_cache_stats() -> Dict[str, Any]:
    return _DF_CACHE.stats()


def _sort_slicer_values(col_name: str, vals: List[str]) -> List[str]:
    low = col_name.lower()
    if "week" in low or all(v in WEEKDAY_ORDER for v in vals):
        return sorted(vals, key=lambda x: WEEKDAY_ORDER.index(x) if x in WEEKDAY_ORDER else 99)
    if "quarter" in low or all(v in QUARTER_ORDER for v in vals):
        return sorted(vals, key=lambda x: QUARTER_ORDER.index(x) if x in QUARTER_ORDER else 99)
    return sorted(vals)


def _compute_dataset_metadata(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute column roles, slicer options, and hierarchies once per cached DataFrame."""
    cat_cols: List[str] = []
    num_cols: List[str] = []
    for c in df.columns:
        s = df[c]
        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            num_cols.append(str(c))
        elif s.dtype == object or pd.api.types.is_string_dtype(s) or isinstance(s.dtype, pd.CategoricalDtype):
            # Fast bounded unique check for slicer eligibility (2..40 unique values)
            nunique = int(s.nunique(dropna=True))
            if 2 <= nunique <= 40:
                cat_cols.append(str(c))

    priority_cats = [
        c for c in cat_cols
        if any(k in c.lower() for k in ("weekday", "quarter", "region", "category", "channel", "product", "department", "status"))
    ]
    ordered_slicer_cols = priority_cats + [c for c in cat_cols if c not in priority_cats]

    # Precompute up to 20 slicers × 200 options so subsequent filter queries do 0 full-column scans
    all_slicer_options = {
        c: _sort_slicer_values(c, [str(v) for v in df[c].dropna().unique()[:200]])
        for c in ordered_slicer_cols[:20]
    }
    hierarchies = detect_hierarchies(df, cat_cols)

    return {
        "cat_cols": cat_cols,
        "num_cols": num_cols,
        "ordered_slicer_cols": ordered_slicer_cols,
        "all_slicer_options": all_slicer_options,
        "hierarchies": hierarchies,
        "total_records": int(len(df)),
    }


def _resolve_active_path(dataset: Dataset) -> Tuple[Path, str]:
    if dataset.cleaned_path:
        cp = Path(dataset.cleaned_path)
        if cp.exists():
            return cp, "csv"
    if dataset.original_path:
        op = Path(dataset.original_path)
        if op.exists():
            return op, (dataset.file_type or op.suffix.lstrip(".")).lower()
    raise FileNotFoundError(f"Dataset file not found for dataset '{dataset.id}'.")


def load_cached_dataset_bundle(dataset: Dataset) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Load dataset DataFrame + precomputed slicer metadata via bounded user-isolated LRU cache."""
    active_path, ext = _resolve_active_path(dataset)
    st = active_path.stat()
    path_str = str(active_path)
    user_id = str(dataset.user_id)

    cached = _DF_CACHE.get(user_id, dataset.id, path_str, st.st_mtime_ns, st.st_size)
    if cached is not None:
        return cached.df, cached.meta

    df = load_dataset(path_str, ext)
    meta = _compute_dataset_metadata(df)
    mem_bytes = int(df.memory_usage(deep=False).sum()) + 4096

    _DF_CACHE.put(
        _CachedDatasetEntry(
            user_id=user_id,
            dataset_id=dataset.id,
            path_str=path_str,
            mtime_ns=st.st_mtime_ns,
            file_size=st.st_size,
            memory_bytes=mem_bytes,
            cached_at=time.monotonic(),
            df=df,
            meta=meta,
        )
    )
    return df, meta


def load_active_dataframe(dataset: Dataset) -> pd.DataFrame:
    df, _ = load_cached_dataset_bundle(dataset)
    return df


def apply_filters(df: pd.DataFrame, filters: Optional[Dict[str, Any]]) -> pd.DataFrame:
    """Apply multi-select categorical, date range, numeric range, and drill-down filters with a single mask pass."""
    if not filters or df.empty:
        return df

    cat_map = filters.get("categorical") or {}
    crumbs = filters.get("breadcrumbs") or []
    date_filter = filters.get("date_range") or {}
    num_filter = filters.get("numeric_range") or {}

    has_cat = any(bool(v) and c in df.columns for c, v in cat_map.items())
    has_crumbs = any(
        crumb.get("column") in df.columns and crumb.get("value") is not None
        for crumb in crumbs
    )
    d_col = date_filter.get("column")
    has_date = bool(d_col and d_col in df.columns and (date_filter.get("start") or date_filter.get("end")))
    n_col = num_filter.get("column")
    has_num = bool(
        n_col
        and n_col in df.columns
        and (
            (num_filter.get("min") is not None and num_filter.get("min") != "")
            or (num_filter.get("max") is not None and num_filter.get("max") != "")
        )
    )

    # Zero-copy fast path when no filters are active
    if not (has_cat or has_crumbs or has_date or has_num):
        return df

    mask = pd.Series(True, index=df.index)

    # 1. Categorical multi-select filters
    for col, values in cat_map.items():
        if col in df.columns and values:
            allowed = {str(v) for v in values}
            mask &= df[col].astype(str).isin(allowed)

    # 2. Drill-down breadcrumbs
    for crumb in crumbs:
        col = crumb.get("column")
        val = crumb.get("value")
        if col in df.columns and val is not None:
            mask &= df[col].astype(str) == str(val)

    # 3. Date range filter
    if has_date and d_col:
        parsed = pd.to_datetime(df[d_col], errors="coerce")
        if date_filter.get("start"):
            start_dt = pd.to_datetime(date_filter["start"], errors="coerce")
            if pd.notna(start_dt):
                mask &= parsed >= start_dt
        if date_filter.get("end"):
            end_dt = pd.to_datetime(date_filter["end"], errors="coerce")
            if pd.notna(end_dt):
                mask &= parsed <= end_dt

    # 4. Numeric range filter
    if has_num and n_col:
        nums = pd.to_numeric(df[n_col], errors="coerce")
        if num_filter.get("min") is not None and num_filter.get("min") != "":
            try:
                mask &= nums >= float(num_filter["min"])
            except (TypeError, ValueError):
                pass
        if num_filter.get("max") is not None and num_filter.get("max") != "":
            try:
                mask &= nums <= float(num_filter["max"])
            except (TypeError, ValueError):
                pass

    return df.loc[mask]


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
    """Column-projected, vectorized server-side aggregation for any Recharts visual (fast on 100+ col datasets)."""
    if df.empty or dimension not in df.columns:
        return []

    if measure not in df.columns or agg == "count":
        counts = df[dimension].value_counts(dropna=False).head(limit)
        return [
            {"name": "Missing" if pd.isna(k) else str(k), "value": int(v)}
            for k, v in counts.items()
        ]

    # Project ONLY the 2-3 columns needed instead of copying the entire 100-column DataFrame!
    agg_fn = agg if agg in ("sum", "mean", "min", "max", "count") else "sum"
    has_sec = bool(secondary_measure and secondary_measure in df.columns and secondary_measure != measure and secondary_measure != dimension)

    dim_series = df[dimension]
    meas_series = pd.to_numeric(df[measure], errors="coerce") if not pd.api.types.is_numeric_dtype(df[measure]) else df[measure]

    if not has_sec:
        grouped_s = meas_series.groupby(dim_series, dropna=False, observed=True).agg(agg_fn)
        top_s = grouped_s.sort_values(ascending=False).head(limit)
        return [
            {"name": "Missing" if pd.isna(k) else str(k), "value": safe_to_python(v) or 0}
            for k, v in top_s.items()
        ]

    sec_series = (
        pd.to_numeric(df[secondary_measure], errors="coerce")
        if not pd.api.types.is_numeric_dtype(df[secondary_measure])
        else df[secondary_measure]
    )
    proj = pd.DataFrame({"_dim": dim_series, "_m1": meas_series, "_m2": sec_series})
    grouped = (
        proj.groupby("_dim", dropna=False, observed=True)
        .agg(_m1=("_m1", agg_fn), _m2=("_m2", agg_fn))
        .sort_values("_m1", ascending=False)
        .head(limit)
    )
    return [
        {
            "name": "Missing" if pd.isna(idx) else str(idx),
            "value": safe_to_python(row["_m1"]) or 0,
            "value2": safe_to_python(row["_m2"]) or 0,
        }
        for idx, row in grouped.iterrows()
    ]


def export_filtered_csv_bytes(dataset: Dataset, filters: Optional[Dict[str, Any]]) -> bytes:
    df = load_active_dataframe(dataset)
    filtered = apply_filters(df, filters).copy()
    for col in filtered.select_dtypes(include=["object"]).columns:
        filtered[col] = filtered[col].apply(neutralize_formula_cell)
    buf = io.StringIO()
    filtered.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8")
