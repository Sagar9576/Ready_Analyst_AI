from typing import Any, Dict, List
import numpy as np
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.services.file_processor import safe_to_python

NON_METRIC_KEYWORDS = (
    "latitude", "longitude", "_lat", "_lon", "postal", "zip", "pincode",
    "phone", "mobile", "year", "month_num", "day_num", "_id", "flag", "is_",
)


def is_business_metric_column(col_name: str) -> bool:
    low = col_name.lower()
    if low in ("id", "year", "month", "day", "lat", "lon", "lng"):
        return False
    return not any(k in low for k in NON_METRIC_KEYWORDS)


class EDAAgent(BaseAgent):
    step_number = 4
    agent_name = "EDAAgent"
    task_description = "Computing descriptive statistics, distributions, validated correlations, and date-verified trends"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]

        all_num_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        business_num_cols = [c for c in all_num_cols if is_business_metric_column(c)] or all_num_cols
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
        date_cols = [c for c in understanding.get("date_columns", []) if c in df.columns]

        # 1. Descriptive statistics & percentage histograms
        descriptive_stats: Dict[str, Dict[str, Any]] = {}
        distributions: Dict[str, List[Dict[str, Any]]] = {}
        for col in business_num_cols[:12]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(s) == 0:
                continue
            descriptive_stats[col] = {
                "count": int(len(s)),
                "missing_or_invalid": int(len(df) - len(s)),
                "mean": safe_to_python(s.mean()),
                "median": safe_to_python(s.median()),
                "std": safe_to_python(s.std()),
                "min": safe_to_python(s.min()),
                "q25": safe_to_python(s.quantile(0.25)),
                "q75": safe_to_python(s.quantile(0.75)),
                "max": safe_to_python(s.max()),
                "skewness": safe_to_python(s.skew()) if len(s) > 2 else 0.0,
                "sum": safe_to_python(s.sum()),
            }
            n_bins = min(10, max(4, int(np.sqrt(len(s)))))
            counts, edges = np.histogram(s, bins=n_bins)
            total_s = max(len(s), 1)
            distributions[col] = [
                {
                    "bin": f"{round(float(edges[i]), 1)}–{round(float(edges[i + 1]), 1)}",
                    "count": int(counts[i]),
                    "percent": round((int(counts[i]) / total_s) * 100, 1),
                }
                for i in range(len(counts))
            ]

        # 2. Correlation matrix on semantic business metrics ONLY (excludes lat/lon/year/zip)
        correlation_matrix: Dict[str, Any] = {"columns": [], "matrix": [], "sample_size": len(df)}
        top_correlations: List[Dict[str, Any]] = []
        if len(business_num_cols) >= 2:
            num_df = df[business_num_cols[:10]].apply(pd.to_numeric, errors="coerce")
            corr = num_df.corr().fillna(0)
            cols = list(corr.columns)
            correlation_matrix = {
                "columns": cols,
                "matrix": [[round(float(corr.loc[r, c]), 3) for c in cols] for r in cols],
                "sample_size": int(len(num_df.dropna(how="all"))),
            }
            for i in range(len(cols)):
                for j in range(i + 1, len(cols)):
                    val = float(corr.iloc[i, j])
                    pair_n = int(num_df[[cols[i], cols[j]]].dropna().shape[0])
                    top_correlations.append({
                        "col_a": cols[i],
                        "col_b": cols[j],
                        "correlation": round(val, 3),
                        "sample_size": pair_n,
                        "strength": "Strong" if abs(val) >= 0.7 else ("Moderate" if abs(val) >= 0.3 else "Weak"),
                    })
            top_correlations.sort(key=lambda x: abs(x["correlation"]), reverse=True)
            top_correlations = top_correlations[:8]

        # 3. Categorical breakdowns
        categorical_summary: Dict[str, List[Dict[str, Any]]] = {}
        for col in categorical_cols[:10]:
            vc = df[col].astype(str).value_counts().head(12)
            total = max(len(df), 1)
            categorical_summary[col] = [
                {"name": str(k), "count": int(v), "percent": round((int(v) / total) * 100, 1)}
                for k, v in vc.items()
            ]

        # 4. Validated Time Trends (monthly + quarterly, tracking invalid/missing dates explicitly)
        time_trends: Dict[str, Any] = {}
        if date_cols and business_num_cols:
            d_col = date_cols[0]
            target_candidates = [c for c in understanding.get("target_candidates", []) if c in business_num_cols]
            target_num = target_candidates[0] if target_candidates else business_num_cols[0]
            parsed_dt = pd.to_datetime(df[d_col], errors="coerce")
            valid_mask = parsed_dt.notna() & pd.to_numeric(df[target_num], errors="coerce").notna()
            invalid_date_count = int((~parsed_dt.notna()).sum())
            valid_df = df.loc[valid_mask].copy()
            valid_df["_dt"] = parsed_dt.loc[valid_mask]
            valid_df["_val"] = pd.to_numeric(valid_df[target_num], errors="coerce")
            valid_df["_month"] = valid_df["_dt"].dt.to_period("M").astype(str)
            valid_df["_quarter"] = valid_df["_dt"].dt.to_period("Q").astype(str)

            grouped = (
                valid_df.groupby("_month")["_val"]
                .agg(["sum", "mean", "count"])
                .reset_index()
                .sort_values("_month")
            )
            points = [
                {
                    "period": str(row["_month"]),
                    "total": safe_to_python(row["sum"]),
                    "average": safe_to_python(row["mean"]),
                    "records": int(row["count"]),
                }
                for _, row in grouped.iterrows()
            ]
            if len(points) >= 2:
                first_val = points[0]["total"] or 0
                last_val = points[-1]["total"] or 0
                pct_change = round(((last_val - first_val) / abs(first_val)) * 100, 1) if first_val else 0.0
                time_trends = {
                    "date_column": d_col,
                    "metric": target_num,
                    "valid_records": int(len(valid_df)),
                    "invalid_or_missing_dates": invalid_date_count,
                    "growth_formula": "((last_period_total - first_period_total) / abs(first_period_total)) * 100",
                    "points": points[-24:],
                    "overall_change_pct": pct_change,
                    "direction": "upward" if pct_change > 2 else ("downward" if pct_change < -2 else "stable"),
                }

        summary = (
            f"Profiled {len(descriptive_stats)} business metrics, {len(categorical_summary)} categorical dimensions, "
            f"and {len(top_correlations)} semantic correlations (excluded geo/ID/calendar-part columns)."
        )
        if top_correlations:
            top = top_correlations[0]
            summary += f" Top relationship: {top['col_a']} vs {top['col_b']} (r={top['correlation']}, n={top['sample_size']}, {top['strength']})."

        reasoning = (
            "Filtered out non-metric numeric fields (latitude, longitude, year, IDs) before correlation and trend analysis. "
            "Validated dates before period aggregation and explicitly reported excluded/invalid date counts."
        )

        data = {
            "descriptive_stats": descriptive_stats,
            "distributions": distributions,
            "correlation_matrix": correlation_matrix,
            "top_correlations": top_correlations,
            "categorical_summary": categorical_summary,
            "time_trends": time_trends,
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
