from pathlib import Path
from typing import Any, Dict, Tuple
import pandas as pd
from app.models import AnalysisRun, Dataset
from app.services.file_processor import load_dataset, safe_to_python
from app.services.llm_service import llm_service


def answer_analyst_question(analysis: AnalysisRun, dataset: Dataset, question: str) -> Tuple[str, Dict[str, Any]]:
    """Answer natural language questions using actual dataset calculations and analysis outputs.
    Never fabricates statistics or executes arbitrary user code.
    """
    q_lower = question.lower()
    understanding = analysis.understanding_output or {}
    cleaning = analysis.cleaning_output or {}
    eda = analysis.eda_output or {}
    statistical = analysis.statistical_output or {}
    insights = analysis.insights_output or {}

    data_path = dataset.cleaned_path if (dataset.cleaned_path and Path(dataset.cleaned_path).exists()) else dataset.original_path
    df = load_dataset(data_path, "csv" if data_path == dataset.cleaned_path else dataset.file_type)

    numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
    categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
    target_candidates = understanding.get("target_candidates", [])
    primary_metric = next((c for c in target_candidates if c in numerical_cols), numerical_cols[0] if numerical_cols else None)

    evidence: Dict[str, Any] = {
        "rows_analyzed": len(df),
        "primary_metric": primary_metric,
        "detected_domain": analysis.detected_domain,
    }

    # Compute targeted deterministic evidence based on question intent
    computed_facts = []

    if any(w in q_lower for w in ["quality", "missing", "duplicate", "clean", "problem", "outlier"]):
        evidence["data_quality"] = {
            "score": cleaning.get("data_quality_score"),
            "missing_before": cleaning.get("total_missing_before"),
            "duplicates": cleaning.get("duplicate_count"),
            "outliers": cleaning.get("total_outliers"),
            "missing_by_column": cleaning.get("missing_by_column", {}),
        }
        computed_facts.append(
            f"Data Quality Score is {cleaning.get('data_quality_score')}/100. "
            f"Detected {cleaning.get('total_missing_before', 0):,} missing values, "
            f"{cleaning.get('duplicate_count', 0):,} duplicate rows, and {cleaning.get('total_outliers', 0):,} IQR outliers."
        )

    if any(w in q_lower for w in ["trend", "over time", "declin", "grow", "month", "change"]):
        trend = eda.get("time_trends") or {}
        if trend.get("points"):
            evidence["time_trend"] = trend
            computed_facts.append(
                f"{trend['metric']} moved {trend['overall_change_pct']:+.1f}% ({trend['direction']}) across "
                f"{len(trend['points'])} periods from {trend['points'][0]['period']} to {trend['points'][-1]['period']}."
            )

    if any(w in q_lower for w in ["top", "highest", "best", "most", "rank", "categor", "product", "region", "subject"]):
        if categorical_cols and primary_metric:
            # Match mentioned column if any, else first categorical
            matched_cat = next((c for c in categorical_cols if c.lower() in q_lower), categorical_cols[0])
            matched_num = next((c for c in numerical_cols if c.lower() in q_lower), primary_metric)
            grouped = (
                df.groupby(matched_cat, dropna=True)[matched_num]
                .agg(["sum", "mean", "count"])
                .reset_index()
                .sort_values("sum", ascending=False)
                .head(5)
            )
            top_items = [
                {
                    matched_cat: str(r[matched_cat]),
                    f"total_{matched_num}": safe_to_python(r["sum"]),
                    f"avg_{matched_num}": safe_to_python(r["mean"]),
                    "records": int(r["count"]),
                }
                for _, r in grouped.iterrows()
            ]
            evidence["top_segments"] = top_items
            evidence["chart"] = {
                "type": "bar",
                "title": f"{matched_num} by {matched_cat} (Top {len(top_items)})",
                "data": [{"name": item[matched_cat], "value": item[f"total_{matched_num}"]} for item in top_items],
            }
            leader = top_items[0] if top_items else None
            if leader:
                computed_facts.append(
                    f"Top {matched_cat} by total {matched_num} is '{leader[matched_cat]}' "
                    f"(total: {leader[f'total_{matched_num}']:,}, avg: {leader[f'avg_{matched_num}']:,}). "
                    f"Top 5: {', '.join(item[matched_cat] for item in top_items)}."
                )

    if any(w in q_lower for w in ["correlat", "relationship", "driver", "impact", "why"]):
        corrs = statistical.get("significant_correlations", [])[:3]
        if corrs:
            evidence["correlations"] = corrs
            c0 = corrs[0]
            computed_facts.append(
                f"Strongest correlation is between {c0['feature_a']} and {c0['feature_b']} "
                f"(Pearson r={c0['pearson_r']}, p={c0['p_value']})."
            )

    if any(w in q_lower for w in ["recommend", "action", "improve", "next step"]):
        recs = insights.get("recommendations", [])
        evidence["recommendations"] = recs
        if recs:
            computed_facts.append(
                "Top recommendations: " + " | ".join(f"[{r['priority']}] {r['title']}: {r['action']}" for r in recs[:3])
            )

    # Default summary evidence if nothing specific matched
    if not computed_facts:
        computed_facts.append(insights.get("executive_summary", "Analysis completed."))
        if eda.get("descriptive_stats") and primary_metric in eda["descriptive_stats"]:
            st = eda["descriptive_stats"][primary_metric]
            evidence["primary_metric_stats"] = st
            computed_facts.append(
                f"For {primary_metric}: mean={st['mean']}, median={st['median']}, min={st['min']}, max={st['max']}."
            )

    # Use Gemini if available, strictly grounded in computed evidence
    if llm_service.is_available:
        prompt = (
            "You are Ready Analyst AI's Natural Language Data Analyst. Answer the user's question concisely and accurately "
            "using ONLY the verified dataset facts below. Never fabricate numbers.\n\n"
            f"User Question: {question}\n\n"
            f"Verified Facts: {computed_facts}\n"
            f"Structured Evidence: {evidence}"
        )
        llm_answer = llm_service.generate_text(prompt)
        if llm_answer:
            return llm_answer, evidence

    return " ".join(computed_facts), evidence
