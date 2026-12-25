from typing import Any, Dict, List
import numpy as np
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.services.file_processor import safe_to_python


class EDAAgent(BaseAgent):
    step_number = 4
    agent_name = "EDAAgent"
    task_description = "Computing descriptive statistics, distributions, correlations, and category breakdowns"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]

        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
        date_cols = [c for c in understanding.get("date_columns", []) if c in df.columns]

        # 1. Descriptive statistics
        descriptive_stats: Dict[str, Dict[str, Any]] = {}
        distributions: Dict[str, List[Dict[str, Any]]] = {}
        for col in numerical_cols[:12]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(s) == 0:
                continue
            descriptive_stats[col] = {
                "count": int(len(s)),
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
            # Histogram bins
            counts, edges = np.histogram(s, bins=min(10, max(4, int(np.sqrt(len(s))))))
            distributions[col] = [
                {
                    "bin": f"{round(float(edges[i]), 1)}–{round(float(edges[i + 1]), 1)}",
                    "count": int(counts[i]),
                }
                for i in range(len(counts))
            ]

        # 2. Correlation matrix & top pairs
        correlation_matrix: Dict[str, Any] = {"columns": [], "matrix": []}
        top_correlations: List[Dict[str, Any]] = []
        if len(numerical_cols) >= 2:
            num_df = df[numerical_cols[:10]].apply(pd.to_numeric, errors="coerce")
            corr = num_df.corr().fillna(0)
            cols = list(corr.columns)
            correlation_matrix = {
                "columns": cols,
                "matrix": [[round(float(corr.loc[r, c]), 3) for c in cols] for r in cols],
            }
            for i in range(len(cols)):
                for j in range(i + 1, len(cols)):
                    val = float(corr.iloc[i, j])
                    top_correlations.append({
                        "col_a": cols[i],
                        "col_b": cols[j],
                        "correlation": round(val, 3),
                        "strength": "Strong" if abs(val) >= 0.7 else ("Moderate" if abs(val) >= 0.4 else "Weak"),
                    })
            top_correlations.sort(key=lambda x: abs(x["correlation"]), reverse=True)
            top_correlations = top_correlations[:8]

        # 3. Categorical breakdowns
        categorical_summary: Dict[str, List[Dict[str, Any]]] = {}
        for col in categorical_cols[:8]:
            vc = df[col].astype(str).value_counts().head(10)
            total = max(len(df), 1)
            categorical_summary[col] = [
                {"name": str(k), "count": int(v), "percent": round((int(v) / total) * 100, 1)}
                for k, v in vc.items()
            ]

        # 4. Time trend if date column + primary numerical column exist
        time_trends: Dict[str, Any] = {}
        if date_cols and numerical_cols:
            d_col = date_cols[0]
            month_col = f"{d_col}_month"
            target_num = understanding.get("target_candidates", numerical_cols)[0]
            if target_num not in numerical_cols:
                target_num = numerical_cols[0]
            if month_col in df.columns:
                grouped = (
                    df.groupby(month_col, dropna=True)[target_num]
                    .agg(["sum", "mean", "count"])
                    .reset_index()
                    .sort_values(month_col)
                )
                points = [
                    {
                        "period": str(row[month_col]),
                        "total": safe_to_python(row["sum"]),
                        "average": safe_to_python(row["mean"]),
                        "records": int(row["count"]),
                    }
                    for _, row in grouped.iterrows()
                    if str(row[month_col]) != "NaT"
                ]
                if len(points) >= 2:
                    first_val = points[0]["total"] or 0
                    last_val = points[-1]["total"] or 0
                    pct_change = round(((last_val - first_val) / abs(first_val)) * 100, 1) if first_val else 0.0
                    time_trends = {
                        "date_column": d_col,
                        "metric": target_num,
                        "points": points[-24:],
                        "overall_change_pct": pct_change,
                        "direction": "upward" if pct_change > 2 else ("downward" if pct_change < -2 else "stable"),
                    }

        summary = (
            f"Profiled {len(descriptive_stats)} numerical features, {len(categorical_summary)} categorical dimensions, "
            f"and {len(top_correlations)} variable correlations."
        )
        if top_correlations:
            top = top_correlations[0]
            summary += f" Strongest relationship: {top['col_a']} vs {top['col_b']} (r={top['correlation']})."

        reasoning = (
            "Computed full descriptive statistics, histogram distributions, Pearson correlation matrix, "
            "categorical frequency tables, and period-over-period time aggregations where date fields were detected."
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
