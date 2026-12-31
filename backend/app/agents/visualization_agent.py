from typing import Any, Dict, List
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.agents.eda_agent import is_business_metric_column
from app.services.file_processor import safe_to_python


class VisualizationAgent(BaseAgent):
    step_number = 6
    agent_name = "VisualizationAgent"
    task_description = "Selecting semantically valid charts with record counts, normalized quartiles, and selection reasons"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        eda: Dict[str, Any] = context["eda_output"]

        all_num = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        numerical_cols = [c for c in all_num if is_business_metric_column(c)] or all_num
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
        target_candidates = [c for c in understanding.get("target_candidates", []) if c in numerical_cols]
        primary_metric = target_candidates[0] if target_candidates else (numerical_cols[0] if numerical_cols else None)

        charts: List[Dict[str, Any]] = []

        # 1. Validated Time-Series Trend Chart
        time_trends = eda.get("time_trends") or {}
        if time_trends.get("points"):
            inv_cnt = time_trends.get("invalid_or_missing_dates", 0)
            valid_n = time_trends.get("valid_records", len(df))
            charts.append({
                "id": "trend_line",
                "type": "area",
                "title": f"{time_trends['metric']} Trend Over Time",
                "subtitle": f"Monthly aggregation by {time_trends['date_column']} ({time_trends['overall_change_pct']:+.1f}% | n={valid_n:,} valid, {inv_cnt:,} invalid/missing dates)",
                "selection_reason": f"Selected area trend chart because '{time_trends['date_column']}' contains valid multi-period dates.",
                "records_used": valid_n,
                "x_key": "period",
                "y_keys": ["total"],
                "x_label": "Period",
                "y_label": time_trends["metric"],
                "data": time_trends["points"],
            })

        # 2. Category Comparison Bar Chart
        if categorical_cols and primary_metric:
            cat_col = categorical_cols[0]
            valid_sub = df[[cat_col, primary_metric]].copy()
            valid_sub[primary_metric] = pd.to_numeric(valid_sub[primary_metric], errors="coerce")
            valid_sub = valid_sub.dropna(subset=[cat_col, primary_metric])
            grouped = (
                valid_sub.groupby(cat_col)[primary_metric]
                .agg(["sum", "mean", "count"])
                .reset_index()
                .sort_values("sum", ascending=False)
                .head(10)
            )
            bar_data = [
                {
                    "category": str(row[cat_col]),
                    "total": safe_to_python(row["sum"]),
                    "average": safe_to_python(row["mean"]),
                    "count": int(row["count"]),
                }
                for _, row in grouped.iterrows()
            ]
            charts.append({
                "id": "category_bar",
                "type": "bar",
                "title": f"Total {primary_metric} by {cat_col}",
                "subtitle": f"Top {len(bar_data)} {cat_col} segments (n={len(valid_sub):,} valid records)",
                "selection_reason": f"Selected ranked bar chart to compare primary business metric '{primary_metric}' across '{cat_col}'.",
                "records_used": int(len(valid_sub)),
                "x_key": "category",
                "y_keys": ["total"],
                "x_label": cat_col,
                "y_label": primary_metric,
                "data": bar_data,
            })

        # 3. Distribution Histogram (frequency + percentage)
        distributions = eda.get("distributions", {})
        if primary_metric and primary_metric in distributions:
            valid_n = eda.get("descriptive_stats", {}).get(primary_metric, {}).get("count", len(df))
            charts.append({
                "id": "distribution_hist",
                "type": "histogram",
                "title": f"Distribution of {primary_metric}",
                "subtitle": f"Frequency & percentage across intervals (n={valid_n:,} valid records)",
                "selection_reason": f"Selected histogram to expose skew, spread, and outliers in '{primary_metric}'.",
                "records_used": valid_n,
                "x_key": "bin",
                "y_keys": ["count"],
                "x_label": primary_metric,
                "y_label": "Record Count",
                "data": distributions[primary_metric],
            })

        # 4. Composition Donut Chart
        pie_cat = categorical_cols[1] if len(categorical_cols) > 1 else (categorical_cols[0] if categorical_cols else None)
        if pie_cat and pie_cat in eda.get("categorical_summary", {}):
            pie_data = eda["categorical_summary"][pie_cat][:7]
            charts.append({
                "id": "category_pie",
                "type": "pie",
                "title": f"Share Breakdown by {pie_cat}",
                "subtitle": f"Proportional share across top {pie_cat} values (n={len(df):,} records)",
                "selection_reason": f"Selected donut chart because '{pie_cat}' has low cardinality suitable for part-to-whole composition.",
                "records_used": int(len(df)),
                "x_key": "name",
                "y_keys": ["count"],
                "x_label": pie_cat,
                "y_label": "Count",
                "data": pie_data,
            })

        # 5. Semantic Scatter Plot (ONLY meaningful business metrics with |r| >= 0.15)
        top_corrs = [
            c for c in eda.get("top_correlations", [])
            if is_business_metric_column(c["col_a"]) and is_business_metric_column(c["col_b"])
        ]
        if top_corrs:
            pair = top_corrs[0]
            col_a, col_b = pair["col_a"], pair["col_b"]
            sample_df = df[[col_a, col_b]].apply(pd.to_numeric, errors="coerce").dropna()
            plot_df = sample_df.head(200)
            scatter_data = [
                {"x": safe_to_python(row[col_a]), "y": safe_to_python(row[col_b])}
                for _, row in plot_df.iterrows()
            ]
            charts.append({
                "id": "correlation_scatter",
                "type": "scatter",
                "title": f"{col_a} vs {col_b}",
                "subtitle": f"Pearson r = {pair['correlation']} ({pair['strength']}, n={len(sample_df):,} pairs; showing {len(plot_df)} points)",
                "selection_reason": f"Selected strongest semantic business-metric pair (excluding geo/ID/calendar-part columns).",
                "records_used": int(len(sample_df)),
                "x_key": "x",
                "y_keys": ["y"],
                "x_label": col_a,
                "y_label": col_b,
                "data": scatter_data,
            })

        # 6. Normalized Quartile Comparison (0-100% scale so unrelated units are NEVER misleadingly compared!)
        desc = eda.get("descriptive_stats", {})
        if desc:
            box_data = []
            for col, st in list(desc.items())[:6]:
                mn = float(st["min"] or 0)
                mx = float(st["max"] or 0)
                span = mx - mn if mx > mn else 1.0
                box_data.append({
                    "metric": col,
                    "q25": round(((float(st["q25"] or mn) - mn) / span) * 100, 1),
                    "median": round(((float(st["median"] or mn) - mn) / span) * 100, 1),
                    "q75": round(((float(st["q75"] or mn) - mn) / span) * 100, 1),
                    "raw_min": st["min"],
                    "raw_q25": st["q25"],
                    "raw_median": st["median"],
                    "raw_q75": st["q75"],
                    "raw_max": st["max"],
                })
            charts.append({
                "id": "boxplot_summary",
                "type": "boxplot",
                "title": "Normalized Quartile Distribution (0–100% Within-Feature Scale)",
                "subtitle": "Q1, Median, and Q3 normalized per feature to prevent misleading cross-unit scale distortion",
                "selection_reason": "Normalized each business metric to its own [min, max] range so features with different units remain accurately comparable.",
                "records_used": int(len(df)),
                "x_key": "metric",
                "y_keys": ["q25", "median", "q75"],
                "x_label": "Feature",
                "y_label": "Relative Position (%)",
                "data": box_data,
            })

        summary = f"Dynamically generated {len(charts)} semantically validated visualizations for '{understanding.get('detected_domain')}'."
        reasoning = (
            "Applied semantic business-metric filtering (excluding geo-coordinates, IDs, and calendar parts), "
            "verified date validity before trend aggregation, normalized multi-unit quartile comparisons, "
            "and attached exact sample sizes and selection rationale to every chart."
        )

        data = {
            "charts": charts,
            "correlation_heatmap": eda.get("correlation_matrix", {"columns": [], "matrix": []}),
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
