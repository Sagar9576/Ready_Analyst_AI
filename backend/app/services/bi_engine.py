import re
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from app.models import AnalysisRun, Dataset
from app.services.file_processor import load_dataset, safe_to_python

FORBIDDEN_SQL = re.compile(
    r"\b(DROP|DELETE|UPDATE|INSERT|ALTER|CREATE|ATTACH|DETACH|PRAGMA|REPLACE|VACUUM)\b",
    re.IGNORECASE,
)


def _load_active_df(dataset: Dataset) -> pd.DataFrame:
    if dataset.cleaned_path and Path(dataset.cleaned_path).exists():
        return load_dataset(dataset.cleaned_path, "csv")
    return load_dataset(dataset.original_path, dataset.file_type)


def run_safe_sql(dataset: Dataset, query: str) -> Dict[str, Any]:
    """Execute read-only SQL (CTEs, Window Functions, Joins, Aggregations) against the dataset table `data`."""
    cleaned_q = query.strip().rstrip(";")
    if not cleaned_q:
        raise ValueError("SQL query cannot be empty.")
    if FORBIDDEN_SQL.search(cleaned_q):
        raise ValueError("Only read-only SELECT / WITH queries are permitted.")
    if not re.match(r"^(SELECT|WITH)\b", cleaned_q, re.IGNORECASE):
        raise ValueError("Query must start with SELECT or WITH.")

    df = _load_active_df(dataset)
    conn = sqlite3.connect(":memory:")
    start_ts = time.monotonic()
    timeout_sec = 5.0

    def _timeout_guard():
        return 1 if (time.monotonic() - start_ts) > timeout_sec else 0

    try:
        df.to_sql("data", conn, index=False, if_exists="replace")
        conn.set_progress_handler(_timeout_guard, 10000)
        result_df = pd.read_sql_query(cleaned_q, conn)
    except sqlite3.OperationalError as exc:
        if "interrupted" in str(exc).lower():
            raise ValueError("SQL query exceeded 5-second safety timeout.")
        raise
    finally:
        conn.set_progress_handler(None, 0)
        conn.close()

    rows = [
        {str(col): None if pd.isna(row[col]) else safe_to_python(row[col]) for col in result_df.columns}
        for _, row in result_df.head(200).iterrows()
    ]
    return {
        "columns": [str(c) for c in result_df.columns],
        "rows": rows,
        "total_rows": len(result_df),
    }


def build_pivot_table(
    dataset: Dataset,
    index_col: str,
    value_col: str,
    aggfunc: str = "sum",
    columns_col: Optional[str] = None,
) -> Dict[str, Any]:
    """Excel-grade Pivot Table with SUM, MEAN, COUNT, MIN, MAX and row totals."""
    df = _load_active_df(dataset)
    if index_col not in df.columns:
        raise ValueError(f"Row field '{index_col}' not found.")
    if value_col not in df.columns:
        raise ValueError(f"Value field '{value_col}' not found.")
    if aggfunc not in ("sum", "mean", "count", "min", "max"):
        raise ValueError("aggfunc must be one of: sum, mean, count, min, max.")

    working = df.copy()
    if aggfunc != "count":
        working[value_col] = pd.to_numeric(working[value_col], errors="coerce")

    if columns_col and columns_col in working.columns and columns_col != index_col:
        piv = pd.pivot_table(
            working,
            index=index_col,
            columns=columns_col,
            values=value_col,
            aggfunc=aggfunc,
            fill_value=0,
            margins=True,
            margins_name="Grand Total",
        ).reset_index()
        piv.columns = [str(c) for c in piv.columns]
    else:
        grouped = working.groupby(index_col, dropna=False)[value_col].agg(aggfunc).reset_index()
        grouped.columns = [index_col, f"{aggfunc.upper()}({value_col})"]
        grouped = grouped.sort_values(grouped.columns[1], ascending=False)
        piv = grouped

    rows = [
        {str(col): None if pd.isna(row[col]) else safe_to_python(row[col]) for col in piv.columns}
        for _, row in piv.head(100).iterrows()
    ]
    return {
        "columns": [str(c) for c in piv.columns],
        "rows": rows,
        "total_rows": len(piv),
    }


def compute_forecast(dataset: Dataset, analysis: AnalysisRun, periods: int = 6) -> Dict[str, Any]:
    """Generate a high-accuracy linear + trend forecast for the primary time-series metric."""
    eda = analysis.eda_output or {}
    trend = eda.get("time_trends") or {}
    points = trend.get("points") or []
    if len(points) < 3:
        return {"available": False, "message": "At least 3 time periods with a date column are required for forecasting."}

    y = np.array([float(p["total"] or 0) for p in points], dtype=float)
    x = np.arange(len(y), dtype=float)
    slope, intercept = np.polyfit(x, y, 1)
    fitted = slope * x + intercept
    residuals = y - fitted
    std_err = float(np.std(residuals)) if len(residuals) > 1 else 0.0

    history = [
        {"period": p["period"], "actual": round(float(p["total"] or 0), 2), "forecast": None, "lower": None, "upper": None}
        for p in points
    ]

    future = []
    last_period = points[-1]["period"]
    for step in range(1, periods + 1):
        idx = len(y) - 1 + step
        pred = max(0.0, float(slope * idx + intercept))
        margin = 1.96 * std_err
        future.append({
            "period": f"{last_period} +{step}M",
            "actual": None,
            "forecast": round(pred, 2),
            "lower": round(max(0.0, pred - margin), 2),
            "upper": round(pred + margin, 2),
        })

    # Backtest evaluation: Linear trend vs Naive last-value baseline
    backtest = {"available": False}
    if len(y) >= 4:
        split = max(2, len(y) - 2)
        tr_x, tr_y = np.arange(split, dtype=float), y[:split]
        te_x, te_y = np.arange(split, len(y), dtype=float), y[split:]
        b_slope, b_int = np.polyfit(tr_x, tr_y, 1)
        lin_preds = b_slope * te_x + b_int
        naive_preds = np.full_like(te_y, tr_y[-1])
        lin_mae = float(np.mean(np.abs(te_y - lin_preds)))
        naive_mae = float(np.mean(np.abs(te_y - naive_preds)))
        nonzero = te_y != 0
        lin_mape = float(np.mean(np.abs((te_y[nonzero] - lin_preds[nonzero]) / te_y[nonzero])) * 100) if np.any(nonzero) else 0.0
        backtest = {
            "available": True,
            "holdout_periods": int(len(te_y)),
            "linear_mae": round(lin_mae, 2),
            "linear_mape_pct": round(lin_mape, 2),
            "naive_baseline_mae": round(naive_mae, 2),
            "beats_naive_baseline": bool(lin_mae <= naive_mae),
        }

    return {
        "available": True,
        "metric": trend.get("metric", "Value"),
        "date_column": trend.get("date_column", "Date"),
        "slope_per_period": round(float(slope), 2),
        "backtest": backtest,
        "assumptions": "Linear trend extrapolation assumes steady rate of change; does not model abrupt seasonality shifts.",
        "series": history + future,
    }


def compute_mis_kpi_tracker(
    dataset: Dataset,
    analysis: AnalysisRun,
    custom_benchmark: Optional[float] = None,
    platinum_rate: float = 0.10,
    gold_rate: float = 0.06,
    silver_rate: float = 0.03,
) -> Dict[str, Any]:
    """Generate MIS department/rep performance tracker with documented benchmark & configurable incentive rates."""
    df = _load_active_df(dataset)
    understanding = analysis.understanding_output or {}
    cat_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
    num_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
    if not cat_cols or not num_cols:
        return {"available": False, "message": "Requires at least one categorical and one numerical column."}

    dim = cat_cols[0]
    target_candidates = understanding.get("target_candidates", num_cols)
    metric = next((c for c in target_candidates if c in num_cols), num_cols[0])

    working = df[[dim, metric]].copy()
    working[metric] = pd.to_numeric(working[metric], errors="coerce")
    working = working.dropna(subset=[dim, metric])

    grouped = (
        working.groupby(dim)[metric]
        .agg(["count", "sum", "mean", "min", "max"])
        .reset_index()
        .sort_values("sum", ascending=False)
    )
    mean_total = float(grouped["sum"].mean()) if len(grouped) > 0 else 1.0
    benchmark = float(custom_benchmark) if (custom_benchmark is not None and custom_benchmark > 0) else mean_total
    benchmark_source = (
        "Admin-configured custom target"
        if (custom_benchmark is not None and custom_benchmark > 0)
        else f"Mean total {metric} across all {len(grouped)} {dim} segments"
    )

    tracker_rows = []
    for _, r in grouped.head(25).iterrows():
        total_val = float(r["sum"] or 0)
        attainment = round((total_val / max(benchmark, 1e-6)) * 100, 1)
        if attainment >= 120:
            tier, bonus_rate = "Platinum (120%+)", platinum_rate
        elif attainment >= 100:
            tier, bonus_rate = "Gold (100–119%)", gold_rate
        elif attainment >= 80:
            tier, bonus_rate = "Silver (80–99%)", silver_rate
        else:
            tier, bonus_rate = "Needs Focus (<80%)", 0.0

        tracker_rows.append({
            "entity": str(r[dim]),
            "records": int(r["count"]),
            "total": round(total_val, 2),
            "average": round(float(r["mean"] or 0), 2),
            "min": round(float(r["min"] or 0), 2),
            "max": round(float(r["max"] or 0), 2),
            "target_benchmark": round(benchmark, 2),
            "attainment_pct": attainment,
            "kpi_tier": tier,
            "applied_rate_pct": round(bonus_rate * 100, 2),
            "estimated_incentive": round(total_val * bonus_rate, 2),
        })

    return {
        "available": True,
        "dimension": dim,
        "metric": metric,
        "records_used": int(len(working)),
        "benchmark_target": round(benchmark, 2),
        "benchmark_source": benchmark_source,
        "incentive_formula": "Estimated Incentive = Segment Total × Applied Tier Rate (configurable; estimate only)",
        "tier_rates": {
            "platinum_120_plus": round(platinum_rate * 100, 2),
            "gold_100_to_119": round(gold_rate * 100, 2),
            "silver_80_to_99": round(silver_rate * 100, 2),
            "below_80": 0.0,
        },
        "rows": tracker_rows,
    }
