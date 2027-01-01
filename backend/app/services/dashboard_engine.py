"""Server-side filtering, aggregation, drill-down, bounded LRU dataset caching, and visual data engine."""

from __future__ import annotations

import io
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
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


def _detect_date_columns(df: pd.DataFrame) -> List[str]:
    date_cols: List[str] = []
    date_hints = ("date", "month", "time", "timestamp", "created", "updated", "period", "day")
    for c in df.columns:
        s = df[c]
        name_low = str(c).lower()
        if pd.api.types.is_datetime64_any_dtype(s):
            date_cols.append(str(c))
            continue
        if (s.dtype == object or pd.api.types.is_string_dtype(s)) and any(h in name_low for h in date_hints):
            sample = s.dropna().head(80)
            if len(sample) >= 3:
                parsed = pd.to_datetime(sample, errors="coerce")
                if parsed.notna().mean() >= 0.65:
                    date_cols.append(str(c))
    return date_cols


def _compute_dataset_metadata(df: pd.DataFrame) -> Dict[str, Any]:
    """Compute column roles, date periods, slicer options, and hierarchies once per cached DataFrame."""
    cat_cols: List[str] = []
    num_cols: List[str] = []
    entity_cols: List[str] = []
    date_cols = _detect_date_columns(df)
    date_col_set = set(date_cols)

    for c in df.columns:
        c_str = str(c)
        s = df[c]
        if c_str in date_col_set:
            continue
        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            # Exclude obvious pure-ID integer columns from default numeric KPIs when other metrics exist
            num_cols.append(c_str)
        elif s.dtype == object or pd.api.types.is_string_dtype(s) or isinstance(s.dtype, pd.CategoricalDtype):
            nunique = int(s.nunique(dropna=True))
            if 2 <= nunique <= 40:
                cat_cols.append(c_str)
            elif 2 <= nunique <= max(500, int(len(df) * 0.95)):
                entity_cols.append(c_str)

    priority_cats = [
        c for c in cat_cols
        if any(k in c.lower() for k in ("category", "region", "department", "channel", "segment", "product", "quarter", "weekday", "status", "country", "state", "city"))
    ]
    ordered_slicer_cols = priority_cats + [c for c in cat_cols if c not in priority_cats]

    # Precompute up to 20 slicers × 200 options so subsequent filter queries do 0 full-column scans
    all_slicer_options = {
        c: _sort_slicer_values(c, [str(v) for v in df[c].dropna().unique()[:200]])
        for c in ordered_slicer_cols[:20]
    }
    hierarchies = detect_hierarchies(df, cat_cols)

    primary_date_col = date_cols[0] if date_cols else None
    month_options: List[str] = []
    reporting_period = "All Available Records"
    if primary_date_col and len(df) > 0:
        parsed_dates = pd.to_datetime(df[primary_date_col], errors="coerce").dropna()
        if len(parsed_dates) > 0:
            min_dt = parsed_dates.min()
            max_dt = parsed_dates.max()
            if min_dt.strftime("%b %Y") == max_dt.strftime("%b %Y"):
                reporting_period = min_dt.strftime("%b %Y")
            else:
                reporting_period = f"{min_dt.strftime('%b %Y')} – {max_dt.strftime('%b %Y')}"
            month_options = sorted(parsed_dates.dt.strftime("%Y-%m").unique().tolist())[:36]

    return {
        "cat_cols": cat_cols,
        "num_cols": num_cols,
        "date_cols": date_cols,
        "entity_cols": entity_cols,
        "primary_date_col": primary_date_col,
        "month_options": month_options,
        "reporting_period": reporting_period,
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
    month_filter = filters.get("month")
    month_col = filters.get("date_column") or d_col
    has_month = bool(month_filter and month_col and month_col in df.columns)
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
    if not (has_cat or has_crumbs or has_date or has_month or has_num):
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

    # 3b. Month period filter (YYYY-MM)
    if has_month and month_col:
        parsed_m = pd.to_datetime(df[month_col], errors="coerce").dt.strftime("%Y-%m")
        if isinstance(month_filter, list):
            allowed_months = {str(m) for m in month_filter if m}
            if allowed_months:
                mask &= parsed_m.isin(allowed_months)
        else:
            mask &= parsed_m == str(month_filter)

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


_NULL_LIKE_ID_TOKENS = {"", "nan", "none", "null", "n/a", "na", "nil", "undefined", "-", "--"}


def _humanize_col(col: str) -> str:
    return col.replace("_", " ").strip().title()


def _is_percentage_col(col: str) -> bool:
    low = col.lower()
    if any(k in low for k in ("amount", "revenue", "sales", "cost", "price", "income", "salary", "budget")):
        return False
    return any(k in low for k in ("pct", "percent", "percentage", "margin", "ratio", "rate"))


def _is_non_metric_numeric_col(col: str) -> bool:
    low = col.lower()
    if low == "id" or low.endswith("_id"):
        return True
    if low in ("year", "month", "day", "hour", "minute", "second", "zip", "zipcode", "postal_code", "phone", "latitude", "longitude"):
        return True
    if any(low.endswith(sfx) for sfx in ("_year", "_month", "_day", "_hour", "_phone", "_postal_code", "_zip", "_zipcode", "_latitude", "_longitude")):
        return True
    return False
def _is_per_unit_col(col: str) -> bool:
    low = col.lower()
    return low.startswith("unit_") or "_per_unit" in low or low in ("unit_price", "unit_cost")


def _is_currency_col(col: str) -> bool:
    if _is_percentage_col(col):
        return False
    low = col.lower()
    if any(k in low for k in ("count", "qty", "quantity", "units", "age", "score", "rating", "year", "month", "day", "hour", "lat", "lon", "postal", "zip", "phone", "index", "level", "orders")):
        return False
    if low.endswith("_id") or low == "id":
        return False
    return any(k in low for k in ("gross_amount", "net_revenue", "revenue", "sales", "amount", "profit", "cost", "price", "income", "salary", "budget", "target", "expense", "discount", "tax", "refund", "value", "ebitda", "earnings", "inr", "usd", "eur", "gbp"))


def _currency_tag(col: str) -> str:
    low = col.lower()
    if "_inr" in low or low.startswith("inr_") or "(inr)" in low:
        return "inr"
    if "_usd" in low or low.startswith("usd_") or "(usd)" in low:
        return "usd"
    if "_eur" in low or low.startswith("eur_") or "(eur)" in low:
        return "eur"
    if "_gbp" in low or low.startswith("gbp_") or "(gbp)" in low:
        return "gbp"
    return ""


def _detect_currency_symbol(df: pd.DataFrame, col: str) -> str:
    tag = _currency_tag(col)
    sym_map = {"inr": "₹", "usd": "$", "eur": "€", "gbp": "£"}
    if tag in sym_map:
        return sym_map[tag]
    curr_col = next((str(c) for c in df.columns if str(c).lower() in ("currency", "currency_code")), None)
    if curr_col and len(df) > 0:
        vals = df[curr_col].dropna().astype(str).str.strip().str.upper()
        vals = vals[~vals.str.lower().isin(_NULL_LIKE_ID_TOKENS)]
        uniq = vals.unique().tolist()
        if len(uniq) == 1:
            return sym_map.get(uniq[0].lower(), "")
    return ""


def _format_num(val: Any) -> str:
    if val is None:
        return "0"
    try:
        f = float(val)
    except (TypeError, ValueError):
        return str(val)
    if not np.isfinite(f):
        return "0"
    if abs(f - round(f)) < 1e-6:
        return f"{int(round(f)):,}"
    if abs(f) >= 1000:
        return f"{round(f, 2):,.2f}"
    return f"{round(f, 2):,}"


def _format_pct(val: Any) -> str:
    if val is None:
        return "0.00%"
    try:
        f = float(val)
    except (TypeError, ValueError):
        return "0.00%"
    if not np.isfinite(f):
        return "0.00%"
    return f"{round(f, 2):.2f}%"


def _format_metric_value(val: Any, df: pd.DataFrame, col: str) -> str:
    if _is_percentage_col(col):
        return _format_pct(val)
    try:
        f = float(val)
    except (TypeError, ValueError):
        return str(val)
    if not np.isfinite(f):
        return "0"
    if _is_currency_col(col):
        sym = _detect_currency_symbol(df, col)
        sign = "-" if f < 0 else ""
        abs_f = abs(f)
        if sym:
            return f"{sign}{sym}{abs_f:,.2f}"
        if abs(abs_f - round(abs_f)) < 1e-6:
            return f"{sign}{int(round(abs_f)):,}"
        return f"{sign}{abs_f:,.2f}"
    return _format_num(f)


def _distinct_non_null_count(df: pd.DataFrame, col: str) -> int:
    """Count distinct, non-null, non-empty, non-placeholder identifier values."""
    if df.empty or col not in df.columns:
        return 0
    s = df[col].dropna().astype(str).str.strip()
    valid = s[~s.str.lower().isin(_NULL_LIKE_ID_TOKENS)]
    return int(valid.nunique())


def _clean_numeric_series(df: pd.DataFrame, col: str) -> pd.Series:
    """Return finite numeric values only (drops NaN, None, invalid strings, and +/-inf)."""
    if df.empty or col not in df.columns:
        return pd.Series(dtype=float)
    s = _numeric_series(df, col).replace([np.inf, -np.inf], np.nan).dropna()
    return s


def _select_primary_metric(metric_pool: List[str], requested: Optional[str]) -> Optional[str]:
    """Select the primary aggregate KPI metric, preferring total financial measures over per-unit or % columns."""
    non_pct_pool = [c for c in metric_pool if not _is_percentage_col(c)]
    agg_pool = [c for c in non_pct_pool if not _is_per_unit_col(c)]
    preferred_keywords = (
        "gross_amount",
        "net_revenue",
        "total_revenue",
        "revenue",
        "sales_actual",
        "sales",
        "total_amount",
        "amount",
        "income",
        "salary",
        "profit",
        "value",
        "score",
    )

    if requested and requested in metric_pool:
        if not _is_percentage_col(requested) and (not _is_per_unit_col(requested) or not agg_pool):
            return requested

    chosen = _pick_col_by_keywords(agg_pool, preferred_keywords)
    if chosen:
        return chosen
    if agg_pool:
        return agg_pool[0]
    if non_pct_pool:
        return non_pct_pool[0]
    return metric_pool[0] if metric_pool else None


def _compute_profit_margin_stats(
    df: pd.DataFrame,
    profit_col: Optional[str],
    revenue_col: Optional[str],
    margin_pct_col: Optional[str],
) -> Optional[Dict[str, Any]]:
    """Compute overall Profit Margin accurately:
    1. Prefer (SUM(profit) / SUM(net_revenue)) * 100 when both columns are valid & compatible financial measures.
    2. Otherwise fall back to a validated average of profit_margin_pct (NEVER sum profit_margin_pct!).
    """
    if df.empty:
        return None

    # Method 1: Weighted ratio (SUM(profit) / SUM(net_revenue)) * 100 on compatible finite pairs
    if profit_col and revenue_col and profit_col in df.columns and revenue_col in df.columns:
        tag_p, tag_r = _currency_tag(profit_col), _currency_tag(revenue_col)
        tags_compatible = (tag_p == tag_r) or (not tag_p) or (not tag_r)
        if tags_compatible and not _is_percentage_col(profit_col) and not _is_percentage_col(revenue_col):
            p_raw = _numeric_series(df, profit_col).replace([np.inf, -np.inf], np.nan)
            r_raw = _numeric_series(df, revenue_col).replace([np.inf, -np.inf], np.nan)
            paired_mask = p_raw.notna() & r_raw.notna()
            valid_count = int(paired_mask.sum())
            if valid_count > 0:
                sum_p = float(p_raw.loc[paired_mask].sum())
                sum_r = float(r_raw.loc[paired_mask].sum())
                if sum_r > 0 and abs(sum_p / sum_r) <= 10.0:
                    margin_pct = round((sum_p / sum_r) * 100.0, 2)
                    return {
                        "method": "ratio",
                        "margin_pct": margin_pct,
                        "profit_col": profit_col,
                        "revenue_col": revenue_col,
                        "sum_profit": sum_p,
                        "sum_revenue": sum_r,
                        "valid_count": valid_count,
                    }

    # Method 2: Validated average of profit_margin_pct (NEVER sum!)
    if margin_pct_col and margin_pct_col in df.columns:
        s_mp = _clean_numeric_series(df, margin_pct_col)
        if len(s_mp) > 0:
            bounded = s_mp[s_mp.abs() <= 1000.0]
            valid_s = bounded if len(bounded) > 0 else s_mp
            avg_val = float(valid_s.mean())
            low_name = margin_pct_col.lower()
            if "pct" not in low_name and "percent" not in low_name and float(valid_s.abs().max()) <= 1.0:
                avg_val *= 100.0
            return {
                "method": "avg_pct_column",
                "margin_pct": round(avg_val, 2),
                "margin_pct_col": margin_pct_col,
                "valid_count": int(len(valid_s)),
            }

    return None


def _pick_col_by_keywords(cols: List[str], keywords: Tuple[str, ...], exclude: Optional[set] = None) -> Optional[str]:
    excl = exclude or set()
    for kw in keywords:
        for c in cols:
            if c not in excl and kw in c.lower():
                return c
    return None


def _numeric_series(df: pd.DataFrame, col: str) -> pd.Series:
    s = df[col]
    return s if pd.api.types.is_numeric_dtype(s) else pd.to_numeric(s, errors="coerce")


def _compute_period_delta(series_vals: List[float]) -> Tuple[Optional[float], str]:
    """Compare latest period (or second half) against previous period (or first half)."""
    clean = [float(v) for v in series_vals if v is not None]
    if len(clean) < 2:
        return None, "stable"
    prev_val, curr_val = clean[-2], clean[-1]
    if abs(prev_val) < 1e-9:
        return None, "neutral"
    pct = round(((curr_val - prev_val) / abs(prev_val)) * 100.0, 1)
    direction = "up" if pct > 0.2 else ("down" if pct < -0.2 else "neutral")
    return pct, direction


def build_executive_dashboard_payload(
    full_df: pd.DataFrame,
    filtered_df: pd.DataFrame,
    meta: Dict[str, Any],
    primary_metric: Optional[str],
    dataset_updated_at: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute a complete, 100% dataset-driven enterprise executive dashboard payload from live DataFrames."""
    num_cols: List[str] = list(meta.get("num_cols") or [])
    cat_cols: List[str] = list(meta.get("cat_cols") or [])
    entity_cols: List[str] = list(meta.get("entity_cols") or [])
    date_col: Optional[str] = meta.get("primary_date_col")

    # Prioritize genuine business metrics over ID, calendar-part, phone, or geo-coordinate columns
    non_id_num_cols = [c for c in num_cols if not _is_non_metric_numeric_col(c)]
    metric_pool = non_id_num_cols if non_id_num_cols else num_cols
    non_pct_metrics = [c for c in metric_pool if not _is_percentage_col(c)]

    m1 = _select_primary_metric(metric_pool, primary_metric if (primary_metric and primary_metric in filtered_df.columns) else None)
    # Strictly distinguish monetary profit column from percentage profit_margin_pct column
    m_profit = _pick_col_by_keywords(
        non_pct_metrics,
        ("profit", "net_profit", "profit_inr", "gross_profit", "net_income", "ebitda", "earnings"),
        exclude={m1} if m1 else set(),
    )
    m_margin_pct = _pick_col_by_keywords(
        metric_pool,
        ("profit_margin_pct", "profit_margin", "net_margin_pct", "gross_margin_pct", "margin_pct", "margin"),
    )
    # Compatible revenue denominator for Profit Margin: prefer net_revenue over gross_amount!
    m_rev_denom = _pick_col_by_keywords(
        non_pct_metrics,
        ("net_revenue", "net_sales", "revenue_inr", "total_revenue", "revenue", "sales_actual", "sales", "gross_amount"),
        exclude={m_profit} if m_profit else set(),
    )
    m_target = _pick_col_by_keywords(non_pct_metrics, ("target", "budget", "forecast", "plan", "quota", "goal", "expected"), exclude={m1} if m1 else set())
    m2 = m_profit or _pick_col_by_keywords(non_pct_metrics, ("cost", "expense", "quantity", "units", "orders", "discount", "rating"), exclude={m1} if m1 else set())
    if not m2:
        m2 = next((c for c in non_pct_metrics if c != m1), None)

    # Smart categorical dimensions for Row 2 & Row 3
    dim_perf = _pick_col_by_keywords(cat_cols, ("region", "category", "department", "channel", "segment", "product", "country", "state", "city", "store")) or (cat_cols[0] if cat_cols else None)
    dim_dist = _pick_col_by_keywords(cat_cols, ("category", "region", "segment", "channel", "payment", "status", "type", "department", "brand"), exclude={dim_perf} if dim_perf else set())
    if not dim_dist:
        dim_dist = next((c for c in cat_cols if c != dim_perf), dim_perf)

    # Best entity dimension for Top 5 Performers (product, customer, store, employee, city, or primary category)
    all_dim_candidates = entity_cols + cat_cols
    dim_top = _pick_col_by_keywords(all_dim_candidates, ("product", "item", "sku", "customer", "client", "store", "branch", "employee", "rep", "city", "brand", "category", "region"))
    if not dim_top:
        dim_top = dim_perf or (all_dim_candidates[0] if all_dim_candidates else None)

    # Distinct entity column for Card 4 (strictly prefer *_id columns over customer_age/segment!)
    all_cols_str = [str(c) for c in filtered_df.columns]
    customer_col = _pick_col_by_keywords(
        all_cols_str,
        ("customer_id", "client_id", "user_id", "member_id", "account_id", "patient_id", "employee_id", "student_id", "customer_name", "customer", "client"),
    )
    order_id_col = _pick_col_by_keywords(all_cols_str, ("order_id", "transaction_id", "invoice_id", "booking_id", "ticket_id"))

    n_full = int(len(full_df))
    n_filt = int(len(filtered_df))
    is_filtered = n_filt != n_full
    filt_share_pct = round((n_filt / max(n_full, 1)) * 100.0, 1)

    # Pre-parse dates on filtered_df once if date_col exists
    parsed_dt = None
    month_series = None
    if date_col and date_col in filtered_df.columns and n_filt > 0:
        parsed_dt = pd.to_datetime(filtered_df[date_col], errors="coerce")
        if parsed_dt.notna().any():
            month_series = parsed_dt.dt.strftime("%Y-%m")
        else:
            parsed_dt = None

    # ---- ROW 2 LEFT: Monthly / Time-Based Trend ----
    trend_data: List[Dict[str, Any]] = []
    trend_title = f"{_humanize_col(m1)} Trend" if m1 else "Record Volume Trend"
    trend_subtitle = "Monthly performance progression"
    trend_x_label = "Month"
    if month_series is not None and n_filt > 0:
        valid_mask = month_series.notna()
        if m1:
            s_m1 = _numeric_series(filtered_df.loc[valid_mask], m1)
            grp = s_m1.groupby(month_series.loc[valid_mask]).sum().sort_index()
            sec_grp = None
            if m2:
                s_m2 = _numeric_series(filtered_df.loc[valid_mask], m2)
                sec_grp = s_m2.groupby(month_series.loc[valid_mask]).sum().sort_index()
            for ym, val in list(grp.items())[-18:]:
                try:
                    lbl = pd.to_datetime(f"{ym}-01").strftime("%b %y")
                except Exception:
                    lbl = str(ym)
                pt: Dict[str, Any] = {"name": lbl, "period": str(ym), "value": safe_to_python(val) or 0}
                if sec_grp is not None and ym in sec_grp.index:
                    pt["value2"] = safe_to_python(sec_grp.loc[ym]) or 0
                trend_data.append(pt)
            trend_title = f"Monthly {_humanize_col(m1)} Trend"
            trend_subtitle = f"Chronological SUM({_humanize_col(m1)}) by {_humanize_col(date_col)}"
        else:
            grp = month_series.loc[valid_mask].value_counts().sort_index()
            for ym, cnt in list(grp.items())[-18:]:
                try:
                    lbl = pd.to_datetime(f"{ym}-01").strftime("%b %y")
                except Exception:
                    lbl = str(ym)
                trend_data.append({"name": lbl, "period": str(ym), "value": int(cnt)})
            trend_title = "Monthly Record Volume"
            trend_subtitle = f"Records by {_humanize_col(date_col)}"
    else:
        # Fallback to ordered temporal category (quarter/month/year/weekday) or primary category
        ord_dim = _pick_col_by_keywords(cat_cols, ("month", "quarter", "year", "week", "day")) or dim_perf
        if ord_dim and ord_dim in filtered_df.columns and n_filt > 0:
            trend_x_label = _humanize_col(ord_dim)
            if m1:
                s_m1 = _numeric_series(filtered_df, m1)
                grp = s_m1.groupby(filtered_df[ord_dim].astype(str)).sum()
                ordered_keys = _sort_slicer_values(ord_dim, list(grp.index))[:12]
                trend_data = [{"name": k, "value": safe_to_python(grp.loc[k]) or 0} for k in ordered_keys]
                trend_title = f"{_humanize_col(m1)} by {_humanize_col(ord_dim)}"
                trend_subtitle = f"Aggregated across {_humanize_col(ord_dim)} (no timestamp column detected)"
            else:
                vc = filtered_df[ord_dim].astype(str).value_counts().head(12)
                trend_data = [{"name": str(k), "value": int(v)} for k, v in vc.items()]
                trend_title = f"Records by {_humanize_col(ord_dim)}"
                trend_subtitle = "Record volume distribution"

    m1_period_pct, m1_period_dir = _compute_period_delta([pt["value"] for pt in trend_data])

    # ---- ROW 1: FIVE DYNAMIC KPI CARDS ----
    kpi_cards: List[Dict[str, Any]] = []
    used_kpi_ids: set = set()

    # Card 1: Primary Metric Total (or Total Records)
    m1_sum = 0.0
    m1_avg = 0.0
    m1_med = 0.0
    m1_max = 0.0
    m1_valid_count = 0
    if m1 and n_filt > 0:
        s1 = _clean_numeric_series(filtered_df, m1)
        m1_valid_count = int(len(s1))
        if m1_valid_count > 0:
            m1_sum = float(s1.sum())
            m1_avg = m1_sum / m1_valid_count
            m1_med = float(s1.median())
            m1_max = float(s1.max())
        s1_full = _clean_numeric_series(full_df, m1)
        full_sum = float(s1_full.sum()) if len(s1_full) > 0 else 0.0
        if is_filtered and full_sum > 0:
            c1_pct = round((m1_sum / full_sum) * 100.0, 1)
            c1_label = f"{c1_pct}% of total"
            c1_dir = "neutral"
        else:
            c1_pct = m1_period_pct
            c1_label = f"{'+' if (c1_pct or 0) > 0 else ''}{c1_pct}% vs prev" if c1_pct is not None else "Active total"
            c1_dir = m1_period_dir
        kpi_cards.append({
            "id": "kpi_primary_total",
            "title": f"Total {_humanize_col(m1)}",
            "icon": "dollar",
            "value": safe_to_python(m1_sum) or 0,
            "formatted_value": _format_metric_value(safe_to_python(m1_sum) or 0, filtered_df, m1),
            "change_pct": c1_pct,
            "change_label": c1_label,
            "direction": c1_dir,
            "description": f"Across {m1_valid_count:,} valid records",
        })
        used_kpi_ids.add(m1)
    else:
        kpi_cards.append({
            "id": "kpi_total_records_primary",
            "title": "Total Records",
            "icon": "layers",
            "value": n_filt,
            "formatted_value": f"{n_filt:,}",
            "change_pct": filt_share_pct if is_filtered else None,
            "change_label": f"{filt_share_pct}% of dataset" if is_filtered else "Full dataset",
            "direction": "neutral",
            "description": f"{len(filtered_df.columns)} columns profiled",
        })

    # Card 2: Total Orders (distinct non-null order_id values, NOT raw row count) / Records
    record_label = "Total Orders" if (order_id_col and "order" in order_id_col.lower()) else (
        "Total Transactions" if (order_id_col and "transaction" in order_id_col.lower()) else (
            "Total Bookings" if (order_id_col and "booking" in order_id_col.lower()) else "Total Records"
        )
    )
    uniq_orders = _distinct_non_null_count(filtered_df, order_id_col) if (order_id_col and order_id_col in filtered_df.columns) else n_filt
    uniq_orders_full = _distinct_non_null_count(full_df, order_id_col) if (order_id_col and order_id_col in full_df.columns) else n_full
    order_share_pct = round((uniq_orders / max(uniq_orders_full, 1)) * 100.0, 1)
    rec_vol_pct = None
    rec_vol_dir = "neutral"
    if month_series is not None and n_filt > 0:
        if order_id_col and order_id_col in filtered_df.columns:
            valid_o = filtered_df[order_id_col].dropna().astype(str).str.strip()
            valid_o = valid_o[~valid_o.str.lower().isin(_NULL_LIKE_ID_TOKENS)]
            om = month_series.reindex(valid_o.index).dropna()
            if len(om) > 0:
                mc = valid_o.reindex(om.index).groupby(om).nunique().sort_index()
                rec_vol_pct, rec_vol_dir = _compute_period_delta([float(v) for v in mc.values])
        else:
            mc = month_series.dropna().value_counts().sort_index()
            rec_vol_pct, rec_vol_dir = _compute_period_delta([float(v) for v in mc.values])
    kpi_cards.append({
        "id": "kpi_record_volume",
        "title": record_label,
        "icon": "shopping",
        "value": uniq_orders,
        "formatted_value": f"{uniq_orders:,}",
        "change_pct": rec_vol_pct if not is_filtered else order_share_pct,
        "change_label": (
            f"{order_share_pct}% in view"
            if is_filtered
            else (f"{'+' if (rec_vol_pct or 0) > 0 else ''}{rec_vol_pct}% vs prev" if rec_vol_pct is not None else "100% active")
        ),
        "direction": "neutral" if is_filtered else rec_vol_dir,
        "description": (
            f"Distinct {_humanize_col(order_id_col)} values"
            if order_id_col
            else f"Out of {n_full:,} cleaned records"
        ),
    })

    # Card 3: Average Primary Metric = SUM(valid values) / count(valid records)
    if m1:
        s1_full_valid = _clean_numeric_series(full_df, m1)
        full_avg = float(s1_full_valid.sum() / len(s1_full_valid)) if len(s1_full_valid) > 0 else 0.0
        avg_vs_full = round(((m1_avg - full_avg) / abs(full_avg)) * 100.0, 1) if (is_filtered and abs(full_avg) > 1e-9) else None
        avg_vs_med = round(((m1_avg - m1_med) / abs(m1_med)) * 100.0, 1) if abs(m1_med) > 1e-9 else None
        c3_pct = avg_vs_full if avg_vs_full is not None else avg_vs_med
        c3_label = (
            f"{'+' if (c3_pct or 0) > 0 else ''}{c3_pct}% vs overall"
            if avg_vs_full is not None
            else (f"Med {_format_metric_value(m1_med, filtered_df, m1)}" if m1_med else "Mean value")
        )
        c3_dir = "up" if (avg_vs_full or 0) > 0.2 else ("down" if (avg_vs_full or 0) < -0.2 else "neutral")
        kpi_cards.append({
            "id": "kpi_primary_avg",
            "title": f"Average {_humanize_col(m1)}",
            "icon": "trending",
            "value": safe_to_python(m1_avg) or 0,
            "formatted_value": _format_metric_value(safe_to_python(m1_avg) or 0, filtered_df, m1),
            "change_pct": c3_pct,
            "change_label": c3_label,
            "direction": c3_dir,
            "description": f"Across {m1_valid_count:,} valid records",
        })
    else:
        kpi_cards.append({
            "id": "kpi_col_count",
            "title": "Total Features",
            "icon": "layers",
            "value": int(len(filtered_df.columns)),
            "formatted_value": f"{len(filtered_df.columns):,}",
            "change_pct": None,
            "change_label": f"{len(cat_cols)} dimensions",
            "direction": "neutral",
            "description": "Structured dataset columns",
        })

    # Card 4: Unique Customers (distinct non-null customer_id values) OR Secondary Metric OR Active Segments
    if customer_col and customer_col in filtered_df.columns:
        n_cust = _distinct_non_null_count(filtered_df, customer_col)
        n_cust_full = _distinct_non_null_count(full_df, customer_col)
        cust_share = round((n_cust / max(n_cust_full, 1)) * 100.0, 1)
        clean_entity_name = _humanize_col(customer_col.replace("_id", "").replace("_name", ""))
        if not clean_entity_name.endswith("s"):
            clean_entity_name = f"{clean_entity_name}s"
        kpi_cards.append({
            "id": "kpi_unique_entities",
            "title": f"Unique {clean_entity_name}",
            "icon": "users",
            "value": n_cust,
            "formatted_value": f"{n_cust:,}",
            "change_pct": cust_share if is_filtered else None,
            "change_label": f"{cust_share}% active" if is_filtered else f"{round(uniq_orders / max(n_cust, 1), 1)} orders/cust",
            "direction": "up" if n_cust > 0 else "neutral",
            "description": f"Distinct non-null {_humanize_col(customer_col)}",
        })
    elif m2 and m2 not in used_kpi_ids and m2 != m_profit:
        s2 = _clean_numeric_series(filtered_df, m2)
        m2_sum = float(s2.sum()) if len(s2) > 0 else 0.0
        m2_avg = float(m2_sum / len(s2)) if len(s2) > 0 else 0.0
        kpi_cards.append({
            "id": "kpi_secondary_metric",
            "title": f"Total {_humanize_col(m2)}",
            "icon": "activity",
            "value": safe_to_python(m2_sum) or 0,
            "formatted_value": _format_metric_value(safe_to_python(m2_sum) or 0, filtered_df, m2),
            "change_pct": None,
            "change_label": f"Avg {_format_metric_value(m2_avg, filtered_df, m2)}",
            "direction": "neutral",
            "description": f"Across {len(s2):,} valid records",
        })
        used_kpi_ids.add(m2)
    elif dim_perf and dim_perf in filtered_df.columns:
        n_segs = _distinct_non_null_count(filtered_df, dim_perf)
        kpi_cards.append({
            "id": "kpi_active_segments",
            "title": f"Active {_humanize_col(dim_perf)}",
            "icon": "users",
            "value": n_segs,
            "formatted_value": f"{n_segs:,}",
            "change_pct": None,
            "change_label": "Distinct groups",
            "direction": "neutral",
            "description": f"Segments in {_humanize_col(dim_perf)}",
        })
    else:
        completeness = round((1.0 - float(filtered_df.isna().sum().sum()) / max(n_filt * max(len(filtered_df.columns), 1), 1)) * 100.0, 1) if n_filt > 0 else 100.0
        kpi_cards.append({
            "id": "kpi_completeness",
            "title": "Data Completeness",
            "icon": "check",
            "value": completeness,
            "formatted_value": _format_pct(completeness),
            "change_pct": completeness,
            "change_label": "Clean cells",
            "direction": "up" if completeness >= 95 else "neutral",
            "description": "Non-null cell coverage",
        })

    # Card 5: Profit Margin (weighted SUM(profit)/SUM(net_revenue)*100 or validated avg(profit_margin_pct), NEVER sum of %!)
    pm_stats = _compute_profit_margin_stats(filtered_df, m_profit, m_rev_denom, m_margin_pct)
    if pm_stats is not None:
        pm_val = pm_stats["margin_pct"]
        pm_delta_pts: Optional[float] = None
        pm_dir = "up" if pm_val > 0 else ("down" if pm_val < 0 else "neutral")
        if month_series is not None and n_filt > 0:
            monthly_margins: List[float] = []
            for ym in sorted(month_series.dropna().unique().tolist())[-12:]:
                sub = filtered_df.loc[month_series == ym]
                sub_pm = _compute_profit_margin_stats(sub, m_profit, m_rev_denom, m_margin_pct)
                if sub_pm is not None:
                    monthly_margins.append(sub_pm["margin_pct"])
            if len(monthly_margins) >= 2:
                pm_delta_pts = round(monthly_margins[-1] - monthly_margins[-2], 2)
                pm_dir = "up" if pm_delta_pts > 0.05 else ("down" if pm_delta_pts < -0.05 else "neutral")

        if pm_stats["method"] == "ratio":
            pm_change_label = (
                f"{'+' if pm_delta_pts > 0 else ''}{pm_delta_pts:.2f} pts vs prev"
                if pm_delta_pts is not None
                else f"Profit {_format_metric_value(pm_stats['sum_profit'], filtered_df, pm_stats['profit_col'])}"
            )
            pm_desc = f"SUM({_humanize_col(pm_stats['profit_col'])}) / SUM({_humanize_col(pm_stats['revenue_col'])})"
        else:
            pm_change_label = (
                f"{'+' if pm_delta_pts > 0 else ''}{pm_delta_pts:.2f} pts vs prev"
                if pm_delta_pts is not None
                else "Validated mean"
            )
            pm_desc = f"Avg {_humanize_col(pm_stats['margin_pct_col'])} ({pm_stats['valid_count']:,} rows)"

        kpi_cards.append({
            "id": "kpi_profit_margin",
            "title": "Profit Margin",
            "icon": "award",
            "value": pm_val,
            "formatted_value": _format_pct(pm_val),
            "change_pct": pm_delta_pts if pm_delta_pts is not None else pm_val,
            "change_label": pm_change_label,
            "direction": pm_dir,
            "description": pm_desc,
        })
    else:
        card5_col = next((c for c in non_pct_metrics if c not in used_kpi_ids), None) or next((c for c in metric_pool if c not in used_kpi_ids), None)
        if card5_col:
            s5 = _clean_numeric_series(filtered_df, card5_col)
            if _is_percentage_col(card5_col):
                c5_val = float(s5.mean()) if len(s5) > 0 else 0.0
                kpi_cards.append({
                    "id": "kpi_fifth_metric",
                    "title": f"Average {_humanize_col(card5_col)}",
                    "icon": "award",
                    "value": safe_to_python(c5_val) or 0,
                    "formatted_value": _format_pct(c5_val),
                    "change_pct": None,
                    "change_label": "Validated mean",
                    "direction": "neutral",
                    "description": f"Across {len(s5):,} valid records",
                })
            else:
                c5_sum = float(s5.sum()) if len(s5) > 0 else 0.0
                c5_avg = float(c5_sum / len(s5)) if len(s5) > 0 else 0.0
                c5_period_pct = None
                c5_dir = "neutral"
                if month_series is not None and n_filt > 0:
                    g5 = _numeric_series(filtered_df, card5_col).replace([np.inf, -np.inf], np.nan).groupby(month_series).sum().sort_index()
                    c5_period_pct, c5_dir = _compute_period_delta([float(v) for v in g5.values])
                kpi_cards.append({
                    "id": "kpi_fifth_metric",
                    "title": f"Total {_humanize_col(card5_col)}",
                    "icon": "award",
                    "value": safe_to_python(c5_sum) or 0,
                    "formatted_value": _format_metric_value(safe_to_python(c5_sum) or 0, filtered_df, card5_col),
                    "change_pct": c5_period_pct,
                    "change_label": (
                        f"{'+' if (c5_period_pct or 0) > 0 else ''}{c5_period_pct}% vs prev"
                        if c5_period_pct is not None
                        else f"Avg {_format_metric_value(c5_avg, filtered_df, card5_col)}"
                    ),
                    "direction": c5_dir,
                    "description": f"Avg {_format_metric_value(c5_avg, filtered_df, card5_col)} per record",
                })
        else:
            kpi_cards.append({
                "id": "kpi_peak_value",
                "title": f"Peak {_humanize_col(m1)}" if m1 else "Data Completeness",
                "icon": "award",
                "value": safe_to_python(m1_max) or 0,
                "formatted_value": _format_metric_value(safe_to_python(m1_max) or 0, filtered_df, m1) if m1 else "100.00%",
                "change_pct": None,
                "change_label": "Highest record",
                "direction": "up",
                "description": f"Max observed {_humanize_col(m1)}" if m1 else "Verified clean records",
            })

    # ---- ROW 2 CENTRE: Category / Regional Performance Chart ----
    perf_data: List[Dict[str, Any]] = []
    if dim_perf and dim_perf in filtered_df.columns and n_filt > 0:
        if m1:
            proj = pd.DataFrame({"_d": filtered_df[dim_perf].fillna("Missing").astype(str), "_v": _numeric_series(filtered_df, m1)})
            grp = proj.groupby("_d", observed=True).agg(value=("_v", "sum"), count=("_v", "count"), avg=("_v", "mean")).sort_values("value", ascending=False)
            for seg, row in grp.head(8).iterrows():
                perf_data.append({
                    "name": str(seg),
                    "value": safe_to_python(row["value"]) or 0,
                    "avg": safe_to_python(row["avg"]) or 0,
                    "count": int(row["count"]),
                })
        else:
            vc = filtered_df[dim_perf].fillna("Missing").astype(str).value_counts().head(8)
            perf_data = [{"name": str(k), "value": int(v), "avg": 0, "count": int(v)} for k, v in vc.items()]

    # ---- ROW 2 RIGHT: Distribution / Contribution Chart ----
    dist_data: List[Dict[str, Any]] = []
    dist_total = 0.0
    if dim_dist and dim_dist in filtered_df.columns and n_filt > 0:
        if m1:
            s_dist = _numeric_series(filtered_df, m1).groupby(filtered_df[dim_dist].fillna("Missing").astype(str)).sum().sort_values(ascending=False)
            positive_s = s_dist[s_dist > 0]
            if len(positive_s) > 0:
                dist_total = float(positive_s.sum())
                top_items = list(positive_s.items())[:6]
                other_val = float(positive_s.iloc[6:].sum()) if len(positive_s) > 6 else 0.0
                for k, v in top_items:
                    dist_data.append({
                        "name": str(k),
                        "value": safe_to_python(v) or 0,
                        "share_pct": round((float(v) / max(dist_total, 1e-9)) * 100.0, 1),
                    })
                if other_val > 0:
                    dist_data.append({
                        "name": "Other",
                        "value": safe_to_python(other_val) or 0,
                        "share_pct": round((other_val / max(dist_total, 1e-9)) * 100.0, 1),
                    })
        else:
            vc = filtered_df[dim_dist].fillna("Missing").astype(str).value_counts()
            dist_total = float(vc.sum())
            for k, v in list(vc.items())[:6]:
                dist_data.append({"name": str(k), "value": int(v), "share_pct": round((float(v) / max(dist_total, 1e-9)) * 100.0, 1)})

    # ---- ROW 3 LEFT: Actual vs Target / Comparative Analysis ----
    comp_metric = m_target or m_profit or m2
    comp_dim = dim_perf or dim_dist
    comparison_panel: Dict[str, Any] = {
        "available": False,
        "mode": "unavailable",
        "title": "Comparative Performance",
        "subtitle": "Requires a target or companion numeric column",
        "dimension": comp_dim or "",
        "series1_label": _humanize_col(m1) if m1 else "",
        "series2_label": "",
        "data": [],
        "empty_reason": "Upload a dataset with a target/budget or secondary numeric metric to enable comparative analysis.",
    }
    if m1 and comp_metric and comp_metric != m1 and comp_dim and comp_dim in filtered_df.columns and n_filt > 0:
        mode = "actual_vs_target" if comp_metric == m_target else "metric_comparison"
        proj = pd.DataFrame({
            "_d": filtered_df[comp_dim].fillna("Missing").astype(str),
            "_a": _numeric_series(filtered_df, m1),
            "_b": _numeric_series(filtered_df, comp_metric),
        })
        grp = proj.groupby("_d", observed=True).agg(actual=("_a", "sum"), comparison=("_b", "sum")).sort_values("actual", ascending=False).head(6)
        rows_comp = []
        for seg, row in grp.iterrows():
            a_val = float(row["actual"]) if pd.notna(row["actual"]) else 0.0
            b_val = float(row["comparison"]) if pd.notna(row["comparison"]) else 0.0
            var_pct = round(((a_val - b_val) / abs(b_val)) * 100.0, 1) if abs(b_val) > 1e-9 else None
            rows_comp.append({
                "name": str(seg),
                "actual": safe_to_python(a_val) or 0,
                "comparison": safe_to_python(b_val) or 0,
                "variance_pct": var_pct,
            })
        comparison_panel = {
            "available": len(rows_comp) > 0,
            "mode": mode,
            "title": (
                f"{_humanize_col(m1)} vs {_humanize_col(comp_metric)}"
                if mode == "actual_vs_target"
                else f"{_humanize_col(m1)} vs {_humanize_col(comp_metric)}"
            ),
            "subtitle": f"Side-by-side comparison by {_humanize_col(comp_dim)}",
            "dimension": comp_dim,
            "series1_label": _humanize_col(m1),
            "series2_label": _humanize_col(comp_metric),
            "data": rows_comp,
            "empty_reason": None,
        }

    # ---- ROW 3 CENTRE: Performance Analysis Table ----
    table_rows: List[Dict[str, Any]] = []
    if dim_perf and dim_perf in filtered_df.columns and n_filt > 0:
        if m1:
            t_dict: Dict[str, Any] = {
                "_d": filtered_df[dim_perf].fillna("Missing").astype(str),
                "_m1": _numeric_series(filtered_df, m1),
            }
            if m_profit and m_profit != m1:
                t_dict["_m2"] = _numeric_series(filtered_df, m_profit)
                if m_rev_denom and m_rev_denom in filtered_df.columns:
                    t_dict["_rev"] = _numeric_series(filtered_df, m_rev_denom)
            elif m2 and m2 != m1:
                t_dict["_m2"] = _numeric_series(filtered_df, m2)
            t_df = pd.DataFrame(t_dict)
            if "_m2" in t_df.columns and "_rev" in t_df.columns:
                grp = t_df.groupby("_d", observed=True).agg(count=("_m1", "count"), total=("_m1", "sum"), avg=("_m1", "mean"), sec=("_m2", "sum"), rev=("_rev", "sum")).sort_values("total", ascending=False)
            elif "_m2" in t_df.columns:
                grp = t_df.groupby("_d", observed=True).agg(count=("_m1", "count"), total=("_m1", "sum"), avg=("_m1", "mean"), sec=("_m2", "sum")).sort_values("total", ascending=False)
            else:
                grp = t_df.groupby("_d", observed=True).agg(count=("_m1", "count"), total=("_m1", "sum"), avg=("_m1", "mean")).sort_values("total", ascending=False)
            grand_total = float(grp["total"].clip(lower=0).sum()) or 1.0
            for seg, row in grp.head(8).iterrows():
                tot_v = float(row["total"]) if pd.notna(row["total"]) else 0.0
                item: Dict[str, Any] = {
                    "segment": str(seg),
                    "count": int(row["count"]),
                    "total": safe_to_python(tot_v) or 0,
                    "avg": safe_to_python(row["avg"]) or 0,
                    "share_pct": round((max(tot_v, 0.0) / grand_total) * 100.0, 1),
                }
                if "_m2" in t_df.columns:
                    sec_v = float(row["sec"]) if pd.notna(row["sec"]) else 0.0
                    item["secondary_total"] = safe_to_python(sec_v) or 0
                    denom_v = float(row["rev"]) if ("_rev" in t_df.columns and pd.notna(row["rev"])) else tot_v
                    if m_profit and denom_v > 0:
                        item["margin_pct"] = round((sec_v / denom_v) * 100.0, 2)
                table_rows.append(item)
        else:
            vc = filtered_df[dim_perf].fillna("Missing").astype(str).value_counts().head(8)
            for k, v in vc.items():
                table_rows.append({
                    "segment": str(k),
                    "count": int(v),
                    "total": int(v),
                    "avg": 0,
                    "share_pct": round((float(v) / max(n_filt, 1)) * 100.0, 1),
                })

    # ---- ROW 3 RIGHT: Top 5 Performers & Lowest Contributors ----
    top_items_out: List[Dict[str, Any]] = []
    bottom_items_out: List[Dict[str, Any]] = []
    if dim_top and dim_top in filtered_df.columns and n_filt > 0:
        if m1:
            proj_top = pd.DataFrame({"_d": filtered_df[dim_top].fillna("Missing").astype(str), "_v": _numeric_series(filtered_df, m1)})
            grp_top = proj_top.groupby("_d", observed=True).agg(value=("_v", "sum"), count=("_v", "count")).sort_values("value", ascending=False)
            top_grand = float(grp_top["value"].clip(lower=0).sum()) or 1.0
            for seg, row in grp_top.head(5).iterrows():
                val = float(row["value"]) if pd.notna(row["value"]) else 0.0
                top_items_out.append({
                    "name": str(seg),
                    "value": safe_to_python(val) or 0,
                    "share_pct": round((max(val, 0.0) / top_grand) * 100.0, 1),
                    "count": int(row["count"]),
                })
            if len(grp_top) >= 7:
                for seg, row in grp_top.tail(2).iloc[::-1].iterrows():
                    val = float(row["value"]) if pd.notna(row["value"]) else 0.0
                    bottom_items_out.append({
                        "name": str(seg),
                        "value": safe_to_python(val) or 0,
                        "share_pct": round((max(val, 0.0) / top_grand) * 100.0, 1),
                        "count": int(row["count"]),
                    })
        else:
            vc_top = filtered_df[dim_top].fillna("Missing").astype(str).value_counts()
            for k, v in vc_top.head(5).items():
                top_items_out.append({"name": str(k), "value": int(v), "share_pct": round((float(v) / max(n_filt, 1)) * 100.0, 1), "count": int(v)})
            if len(vc_top) >= 7:
                for k, v in vc_top.tail(2).iloc[::-1].items():
                    bottom_items_out.append({"name": str(k), "value": int(v), "share_pct": round((float(v) / max(n_filt, 1)) * 100.0, 1), "count": int(v)})

    # ---- ROW 4: COMPACT KEY TREND CARDS (Up to 4 real numeric metrics) ----
    key_trends: List[Dict[str, Any]] = []
    trend_metric_candidates: List[str] = []
    for c in [m1, m_rev_denom, m_profit, m2] + non_pct_metrics + metric_pool:
        if c and c in filtered_df.columns and c not in trend_metric_candidates:
            trend_metric_candidates.append(c)
        if len(trend_metric_candidates) >= 4:
            break

    for mc in trend_metric_candidates:
        s_mc = _numeric_series(filtered_df, mc).replace([np.inf, -np.inf], np.nan)
        valid_s = s_mc.dropna()
        if len(valid_s) == 0:
            continue
        is_pct = _is_percentage_col(mc)
        is_rate_like = is_pct or any(k in mc.lower() for k in ("score", "rating", "age", "price", "discount"))
        current_val = float(valid_s.mean()) if is_rate_like else float(valid_s.sum())
        sparkline: List[Dict[str, Any]] = []
        if month_series is not None:
            agg_fn = "mean" if is_rate_like else "sum"
            g_sp = s_mc.groupby(month_series).agg(agg_fn).sort_index()
            for ym, val in list(g_sp.items())[-10:]:
                sparkline.append({"label": str(ym), "value": safe_to_python(val) or 0})
            period_label = "Monthly trend"
        else:
            # Bucket evenly into up to 8 sequential slices of the filtered dataset
            n_buckets = min(8, max(2, len(valid_s)))
            chunks = np.array_split(valid_s.to_numpy(), n_buckets)
            for idx_b, ch in enumerate(chunks):
                if len(ch) > 0:
                    v_b = float(np.mean(ch)) if is_rate_like else float(np.sum(ch))
                    sparkline.append({"label": f"P{idx_b + 1}", "value": safe_to_python(v_b) or 0})
            period_label = "Sequence trend"
        sp_pct, sp_dir = _compute_period_delta([pt["value"] for pt in sparkline])
        key_trends.append({
            "id": f"trend_{mc}",
            "metric": _humanize_col(mc),
            "agg_label": "Avg" if is_rate_like else "Total",
            "current_value": safe_to_python(current_val) or 0,
            "formatted_value": _format_metric_value(safe_to_python(current_val) or 0, filtered_df, mc),
            "change_pct": sp_pct,
            "direction": sp_dir,
            "period_label": period_label,
            "sparkline": sparkline,
        })

    # ---- BOTTOM SECTION: 4–5 DYNAMIC BUSINESS INSIGHTS ----
    business_insights: List[Dict[str, Any]] = []

    # 1. Highest-performing category/segment
    if perf_data and dim_perf:
        top_seg = perf_data[0]
        total_perf = sum(max(float(p["value"]), 0.0) for p in perf_data) or 1.0
        share = round((max(float(top_seg["value"]), 0.0) / total_perf) * 100.0, 1)
        business_insights.append({
            "id": "ins_top_segment",
            "category": "Top Performer",
            "title": f"{top_seg['name']} leads {_humanize_col(dim_perf)}",
            "detail": f"Generates {_format_num(top_seg['value'])} ({share}% of visible {_humanize_col(m1) if m1 else 'volume'}) across {top_seg['count']:,} records.",
            "metric_badge": f"{share}% share",
            "tone": "positive",
        })

    # 2. Trend / Growth momentum
    if len(trend_data) >= 2 and m1_period_pct is not None:
        latest_pt = trend_data[-1]
        prev_pt = trend_data[-2]
        verb = "grew" if m1_period_pct >= 0 else "declined"
        business_insights.append({
            "id": "ins_momentum",
            "category": "Trend Momentum",
            "title": f"{_humanize_col(m1) if m1 else 'Volume'} {verb} {abs(m1_period_pct)}% in {latest_pt['name']}",
            "detail": f"Moved from {_format_num(prev_pt['value'])} ({prev_pt['name']}) to {_format_num(latest_pt['value'])} ({latest_pt['name']}).",
            "metric_badge": f"{'+' if m1_period_pct > 0 else ''}{m1_period_pct}%",
            "tone": "positive" if m1_period_pct >= 0 else "warning",
        })
    elif len(perf_data) >= 2 and dim_perf:
        leader, laggard = perf_data[0], perf_data[-1]
        ratio = round(float(leader["value"]) / max(abs(float(laggard["value"])), 1e-9), 1)
        business_insights.append({
            "id": "ins_spread",
            "category": "Segment Spread",
            "title": f"{ratio}x gap across {_humanize_col(dim_perf)}",
            "detail": f"{leader['name']} ({_format_num(leader['value'])}) outperforms {laggard['name']} ({_format_num(laggard['value'])}).",
            "metric_badge": f"{ratio}x gap",
            "tone": "info",
        })

    # 3. Secondary / Regional concentration
    if len(dist_data) >= 2 and dim_dist:
        top2_share = round(sum(float(d["share_pct"]) for d in dist_data[:2]), 1)
        business_insights.append({
            "id": "ins_distribution",
            "category": f"{_humanize_col(dim_dist)} Mix",
            "title": f"Top 2 {_humanize_col(dim_dist)} drive {top2_share}%",
            "detail": f"{dist_data[0]['name']} ({dist_data[0]['share_pct']}%) and {dist_data[1]['name']} ({dist_data[1]['share_pct']}%) dominate overall contribution.",
            "metric_badge": f"{top2_share}% top-2",
            "tone": "warning" if top2_share >= 70 else "info",
        })

    # 4. Statistical outlier / anomaly signal
    if m1 and n_filt >= 10:
        s_out = _numeric_series(filtered_df, m1).dropna()
        if len(s_out) >= 10:
            q1 = float(s_out.quantile(0.25))
            q3 = float(s_out.quantile(0.75))
            iqr = q3 - q1
            if iqr > 0:
                upper_fence = q3 + 1.5 * iqr
                outliers = s_out[s_out > upper_fence]
                out_cnt = int(len(outliers))
                out_pct = round((out_cnt / len(s_out)) * 100.0, 1)
                if out_cnt > 0:
                    business_insights.append({
                        "id": "ins_anomalies",
                        "category": "Anomaly Detection",
                        "title": f"{out_cnt:,} high-value {_humanize_col(m1)} outliers",
                        "detail": f"{out_pct}% of records exceed the IQR upper fence ({_format_num(upper_fence)}), peaking at {_format_num(float(outliers.max()))}.",
                        "metric_badge": f"{out_cnt:,} outliers",
                        "tone": "warning",
                    })
                else:
                    business_insights.append({
                        "id": "ins_stability",
                        "category": "Distribution Health",
                        "title": f"Consistent {_humanize_col(m1)} distribution",
                        "detail": f"No extreme high-side IQR outliers detected; interquartile range spans {_format_num(q1)} to {_format_num(q3)}.",
                        "metric_badge": "0 outliers",
                        "tone": "positive",
                    })

    # 5. Profitability / Efficiency Opportunity
    if table_rows and any("margin_pct" in r for r in table_rows):
        best_margin = max((r for r in table_rows if "margin_pct" in r), key=lambda r: r["margin_pct"])
        business_insights.append({
            "id": "ins_opportunity",
            "category": "Profit Opportunity",
            "title": f"{best_margin['segment']} yields highest margin",
            "detail": f"Achieves {best_margin['margin_pct']}% margin ({_format_num(best_margin.get('secondary_total', 0))} on {_format_num(best_margin['total'])}); strong candidate for expansion.",
            "metric_badge": f"{best_margin['margin_pct']}% margin",
            "tone": "positive",
        })
    elif table_rows and m1:
        best_avg = max(table_rows, key=lambda r: float(r.get("avg") or 0))
        business_insights.append({
            "id": "ins_efficiency",
            "category": "Efficiency Signal",
            "title": f"Highest avg {_humanize_col(m1)} in {best_avg['segment']}",
            "detail": f"Averages {_format_num(best_avg['avg'])} per record vs overall mean of {_format_num(m1_avg)}.",
            "metric_badge": f"Avg {_format_num(best_avg['avg'])}",
            "tone": "info",
        })

    return {
        "header": {
            "date_column": date_col,
            "reporting_period": meta.get("reporting_period") or "All Available Records",
            "last_updated": dataset_updated_at,
            "month_options": meta.get("month_options") or [],
        },
        "kpi_cards": kpi_cards[:5],
        "row2": {
            "trend_chart": {
                "available": len(trend_data) > 0,
                "title": trend_title,
                "subtitle": trend_subtitle,
                "chart_type": "area" if month_series is not None else "line",
                "x_label": trend_x_label,
                "y_label": _humanize_col(m1) if m1 else "Records",
                "series_name": _humanize_col(m1) if m1 else "Records",
                "secondary_name": _humanize_col(m2) if (month_series is not None and m2) else None,
                "data": trend_data,
                "empty_reason": None if trend_data else "No date or categorical column available for trend visualization.",
            },
            "performance_chart": {
                "available": len(perf_data) > 0,
                "title": f"{_humanize_col(m1) if m1 else 'Volume'} by {_humanize_col(dim_perf)}" if dim_perf else "Category Performance",
                "subtitle": f"Top {len(perf_data)} segments • click bar to filter" if dim_perf else "No categorical dimension detected",
                "dimension": dim_perf or "",
                "measure": _humanize_col(m1) if m1 else "Records",
                "data": perf_data,
                "empty_reason": None if perf_data else "No categorical or regional dimension available in this dataset.",
            },
            "distribution_chart": {
                "available": len(dist_data) > 0,
                "title": f"Contribution by {_humanize_col(dim_dist)}" if dim_dist else "Share Distribution",
                "subtitle": f"Percentage share of {_humanize_col(m1) if m1 else 'records'}" if dim_dist else "No grouping dimension detected",
                "dimension": dim_dist or "",
                "measure": _humanize_col(m1) if m1 else "Records",
                "total": safe_to_python(dist_total) or 0,
                "data": dist_data,
                "empty_reason": None if dist_data else "No positive distribution segments available under current filters.",
            },
        },
        "row3": {
            "comparison_panel": comparison_panel,
            "performance_table": {
                "available": len(table_rows) > 0,
                "title": f"{_humanize_col(dim_perf)} Performance Breakdown" if dim_perf else "Performance Analysis Table",
                "dimension": _humanize_col(dim_perf) if dim_perf else "Segment",
                "measure": _humanize_col(m1) if m1 else "Records",
                "secondary_measure": _humanize_col(m_profit or m2) if (m_profit or m2) and any("secondary_total" in r for r in table_rows) else None,
                "has_margin": any("margin_pct" in r for r in table_rows),
                "rows": table_rows,
                "empty_reason": None if table_rows else "No categorical dimension available for tabular breakdown.",
            },
            "top_performers": {
                "available": len(top_items_out) > 0,
                "title": f"Top 5 {_humanize_col(dim_top)}" if dim_top else "Top 5 Performers",
                "subtitle": f"Highest & lowest {_humanize_col(m1) if m1 else 'volume'} contributors",
                "dimension": dim_top or "",
                "measure": _humanize_col(m1) if m1 else "Records",
                "top": top_items_out,
                "bottom": bottom_items_out,
                "empty_reason": None if top_items_out else "No entity or category column available for ranking.",
            },
        },
        "key_trends": key_trends,
        "business_insights": business_insights[:5],
    }
