from typing import Any, Dict, List
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.services.file_processor import safe_to_python


class VisualizationAgent(BaseAgent):
    step_number = 6
    agent_name = "VisualizationAgent"
    task_description = "Selecting optimal chart types and preparing dynamic visualization payloads"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        eda: Dict[str, Any] = context["eda_output"]

        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
        target_candidates = understanding.get("target_candidates", [])
        primary_metric = next((c for c in target_candidates if c in numerical_cols), numerical_cols[0] if numerical_cols else None)

        charts: List[Dict[str, Any]] = []

        # 1. Time-series Line/Area Chart (if time trends exist)
        time_trends = eda.get("time_trends") or {}
        if time_trends.get("points"):
            charts.append({
                "id": "trend_line",
                "type": "area",
                "title": f"{time_trends['metric']} Trend Over Time",
                "subtitle": f"Monthly aggregation by {time_trends['date_column']} ({time_trends['overall_change_pct']}% overall change)",
                "x_key": "period",
                "y_keys": ["total", "average"],
                "x_label": "Period",
                "y_label": time_trends["metric"],
                "data": time_trends["points"],
            })

        # 2. Category Comparison Bar Chart (top categorical vs primary metric)
        if categorical_cols and primary_metric:
            cat_col = categorical_cols[0]
            grouped = (
                df.groupby(cat_col, dropna=True)[primary_metric]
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
                "title": f"{primary_metric} by {cat_col}",
                "subtitle": f"Top {len(bar_data)} {cat_col} segments ranked by total {primary_metric}",
                "x_key": "category",
                "y_keys": ["total"],
                "x_label": cat_col,
                "y_label": primary_metric,
                "data": bar_data,
            })

        # 3. Distribution Histogram for primary numerical metric
        distributions = eda.get("distributions", {})
        if primary_metric and primary_metric in distributions:
            charts.append({
                "id": "distribution_hist",
                "type": "histogram",
                "title": f"Distribution of {primary_metric}",
                "subtitle": "Frequency distribution across value intervals",
                "x_key": "bin",
                "y_keys": ["count"],
                "x_label": primary_metric,
                "y_label": "Record Count",
                "data": distributions[primary_metric],
            })

        # 4. Pie / Donut Chart for secondary categorical share (or first if <= 8 categories)
        pie_cat = categorical_cols[1] if len(categorical_cols) > 1 else (categorical_cols[0] if categorical_cols else None)
        if pie_cat and pie_cat in eda.get("categorical_summary", {}):
            pie_data = eda["categorical_summary"][pie_cat][:7]
            charts.append({
                "id": "category_pie",
                "type": "pie",
                "title": f"Share Breakdown by {pie_cat}",
                "subtitle": f"Proportional distribution across top {pie_cat} values",
                "x_key": "name",
                "y_keys": ["count"],
                "x_label": pie_cat,
                "y_label": "Count",
                "data": pie_data,
            })

        # 5. Scatter Plot for top correlated numerical pair
        top_corrs = eda.get("top_correlations", [])
        if top_corrs:
            pair = top_corrs[0]
            col_a, col_b = pair["col_a"], pair["col_b"]
            sample_df = df[[col_a, col_b]].apply(pd.to_numeric, errors="coerce").dropna().head(150)
            scatter_data = [
                {"x": safe_to_python(row[col_a]), "y": safe_to_python(row[col_b])}
                for _, row in sample_df.iterrows()
            ]
            charts.append({
                "id": "correlation_scatter",
                "type": "scatter",
                "title": f"{col_a} vs {col_b}",
                "subtitle": f"Relationship scatter plot (Pearson r = {pair['correlation']}, {pair['strength']})",
                "x_key": "x",
                "y_keys": ["y"],
                "x_label": col_a,
                "y_label": col_b,
                "data": scatter_data,
            })

        # 6. Box Plot summary for top numerical columns
        desc = eda.get("descriptive_stats", {})
        if desc:
            box_data = [
                {
                    "metric": col,
                    "min": stats_obj["min"],
                    "q25": stats_obj["q25"],
                    "median": stats_obj["median"],
                    "q75": stats_obj["q75"],
                    "max": stats_obj["max"],
                }
                for col, stats_obj in list(desc.items())[:6]
            ]
            charts.append({
                "id": "boxplot_summary",
                "type": "boxplot",
                "title": "Spread & Quartile Summary",
                "subtitle": "Min, Q1, Median, Q3, and Max across key numerical features",
                "x_key": "metric",
                "y_keys": ["min", "q25", "median", "q75", "max"],
                "x_label": "Feature",
                "y_label": "Value",
                "data": box_data,
            })

        summary = f"Dynamically generated {len(charts)} interactive visualizations tailored to the '{understanding.get('detected_domain')}' dataset."
        reasoning = (
            "Selected chart types based on detected column semantics: area charts for time-series trends, "
            "ranked bar charts for category comparisons, histograms for numerical distributions, "
            "donut charts for composition, scatter plots for top correlations, and quartile summaries."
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
