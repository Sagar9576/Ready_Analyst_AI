import difflib
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import pandas as pd
from app.models import AnalysisRun, Dataset
from app.services.file_processor import load_dataset, safe_to_python
from app.services.llm_service import llm_service


def _match_column(query: str, columns: List[str], fallback: Optional[str] = None) -> Optional[str]:
    """Match a column from natural language with substring + fuzzy typo tolerance (e.g. 'profir' -> 'profit_inr')."""
    if not columns:
        return fallback
    q = query.lower()
    words = re.findall(r"[a-z0-9_]+", q)

    # 1. Exact or substring match against column name or its underscore tokens
    for col in columns:
        c_low = col.lower()
        if c_low in q:
            return col
        tokens = [t for t in c_low.split("_") if len(t) >= 3]
        if any(t in words for t in tokens):
            return col

    # 2. Fuzzy token match for typos like "profir" -> "profit", "revanue" -> "revenue"
    col_token_map: Dict[str, str] = {}
    for col in columns:
        for t in col.lower().split("_"):
            if len(t) >= 3:
                col_token_map[t] = col
    all_tokens = list(col_token_map.keys())
    for w in words:
        if len(w) >= 4:
            matches = difflib.get_close_matches(w, all_tokens, n=1, cutoff=0.75)
            if matches:
                return col_token_map[matches[0]]

    return fallback


def _pick_best_metric(numerical_cols: List[str], target_candidates: List[str]) -> Optional[str]:
    """Prefer revenue/sales/profit over unit_price when picking the primary business metric."""
    for kw in ("revenue", "sales", "total_amount", "profit", "income", "marks", "score", "amount"):
        for c in numerical_cols:
            if kw in c.lower():
                return c
    for c in target_candidates:
        if c in numerical_cols:
            return c
    return numerical_cols[0] if numerical_cols else None


def answer_analyst_question(analysis: AnalysisRun, dataset: Dataset, question: str) -> Tuple[str, Dict[str, Any]]:
    """Answer natural language questions using actual dataset calculations and analysis outputs.
    Never fabricates statistics or executes arbitrary user code.
    """
    q_lower = question.lower().strip()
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
    primary_metric = _pick_best_metric(numerical_cols, target_candidates)

    matched_num = _match_column(q_lower, numerical_cols, fallback=primary_metric)
    matched_cat = _match_column(q_lower, categorical_cols, fallback=categorical_cols[0] if categorical_cols else None)

    evidence: Dict[str, Any] = {
        "rows_analyzed": len(df),
        "primary_metric": matched_num,
        "detected_domain": analysis.detected_domain,
    }
    response_parts: List[str] = []

    # 1. Direct Max / Min / Total / Average metric questions (e.g. "max profit", "highest revenue", "total sales")
    is_stat_q = any(w in q_lower for w in ["max", "maximum", "highest", "min", "minimum", "lowest", "total", "sum", "average", "avg", "mean"])
    is_strategy_q = any(
        w in q_lower
        for w in ["suggest", "focus", "increase", "grow", "boost", "improve", "maximize", "strategy", "recommend", "action", "advice", "how to", "what to"]
    )

    if is_stat_q and not is_strategy_q and matched_num:
        s = pd.to_numeric(df[matched_num], errors="coerce").dropna()
        if len(s) > 0:
            max_val = safe_to_python(s.max())
            min_val = safe_to_python(s.min())
            sum_val = safe_to_python(s.sum())
            avg_val = safe_to_python(s.mean())
            evidence["metric_stats"] = {
                "column": matched_num,
                "max": max_val,
                "min": min_val,
                "sum": sum_val,
                "average": avg_val,
            }

            if any(w in q_lower for w in ["max", "maximum", "highest"]):
                max_idx = s.idxmax()
                row_ctx = ""
                if matched_cat and matched_cat in df.columns:
                    row_ctx = f" (achieved by {matched_cat}: '{df.loc[max_idx, matched_cat]}')"
                response_parts.append(
                    f"The maximum single-record {matched_num} is {max_val:,.2f}{row_ctx}. "
                    f"Across all {len(s):,} records, total {matched_num} is {sum_val:,.2f} with an average of {avg_val:,.2f}."
                )
            elif any(w in q_lower for w in ["min", "minimum", "lowest"]):
                min_idx = s.idxmin()
                row_ctx = ""
                if matched_cat and matched_cat in df.columns:
                    row_ctx = f" ({matched_cat}: '{df.loc[min_idx, matched_cat]}')"
                response_parts.append(
                    f"The minimum {matched_num} is {min_val:,.2f}{row_ctx}, compared to an average of {avg_val:,.2f}."
                )
            elif any(w in q_lower for w in ["average", "avg", "mean"]):
                response_parts.append(
                    f"The average {matched_num} is {avg_val:,.2f} (min: {min_val:,.2f}, max: {max_val:,.2f}, total: {sum_val:,.2f})."
                )
            else:
                response_parts.append(
                    f"Total {matched_num} across {len(s):,} records is {sum_val:,.2f} (average: {avg_val:,.2f}, peak: {max_val:,.2f})."
                )

            # Also include top category breakdown chart for richer context
            if matched_cat:
                grouped = (
                    df.groupby(matched_cat, dropna=True)[matched_num]
                    .sum()
                    .reset_index()
                    .sort_values(matched_num, ascending=False)
                    .head(5)
                )
                evidence["chart"] = {
                    "type": "bar",
                    "title": f"Total {matched_num} by {matched_cat} (Top {len(grouped)})",
                    "data": [{"name": str(r[matched_cat]), "value": safe_to_python(r[matched_num])} for _, r in grouped.iterrows()],
                }

    # 2. Data Quality questions
    if any(w in q_lower for w in ["quality", "missing", "duplicate", "clean", "problem", "outlier"]):
        evidence["data_quality"] = {
            "score": cleaning.get("data_quality_score"),
            "missing_before": cleaning.get("total_missing_before"),
            "duplicates": cleaning.get("duplicate_count"),
            "outliers": cleaning.get("total_outliers"),
            "missing_by_column": cleaning.get("missing_by_column", {}),
        }
        response_parts.append(
            f"Data Quality Score is {cleaning.get('data_quality_score')}/100. "
            f"Detected {cleaning.get('total_missing_before', 0):,} missing values, "
            f"{cleaning.get('duplicate_count', 0):,} duplicate rows, and {cleaning.get('total_outliers', 0):,} IQR outliers."
        )

    # 3. Trend / Time-series questions
    if any(w in q_lower for w in ["trend", "over time", "declin", "month", "change"]):
        trend = eda.get("time_trends") or {}
        if trend.get("points"):
            evidence["time_trend"] = trend
            response_parts.append(
                f"{trend['metric']} moved {trend['overall_change_pct']:+.1f}% ({trend['direction']}) across "
                f"{len(trend['points'])} periods from {trend['points'][0]['period']} to {trend['points'][-1]['period']}."
            )

    # 4. Top / Ranking / Category breakdown questions
    if any(w in q_lower for w in ["top", "best", "most", "rank", "categor", "product", "region", "subject", "compare"]) and not is_strategy_q:
        if matched_cat and matched_num:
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
            if top_items:
                leader = top_items[0]
                response_parts.append(
                    f"Top {matched_cat} by total {matched_num} is '{leader[matched_cat]}' "
                    f"(total: {leader[f'total_{matched_num}']:,.2f}, avg: {leader[f'avg_{matched_num}']:,.2f}). "
                    f"Top 5: {', '.join(item[matched_cat] for item in top_items)}."
                )

    # 5. Strategic / Actionable Recommendations ("suggest me what to focus now", "how to increase sales and profit")
    if is_strategy_q:
        bullets: List[str] = []
        if matched_cat and primary_metric:
            grouped = (
                df.groupby(matched_cat, dropna=True)[primary_metric]
                .sum()
                .reset_index()
                .sort_values(primary_metric, ascending=False)
            )
            if len(grouped) >= 2:
                top_seg = grouped.iloc[0]
                low_seg = grouped.iloc[-1]
                bullets.append(
                    f"1. Double down on top performer: '{top_seg[matched_cat]}' leads {primary_metric} at {safe_to_python(top_seg[primary_metric]):,.2f}. "
                    f"Expand inventory, marketing, and upsell bundles here."
                )
                bullets.append(
                    f"2. Close the gap on underperformer: '{low_seg[matched_cat]}' has the lowest {primary_metric} ({safe_to_python(low_seg[primary_metric]):,.2f}). "
                    f"Audit pricing, conversion friction, or regional demand."
                )
                evidence["chart"] = {
                    "type": "bar",
                    "title": f"{primary_metric} by {matched_cat} (Focus Areas)",
                    "data": [{"name": str(r[matched_cat]), "value": safe_to_python(r[primary_metric])} for _, r in grouped.head(5).iterrows()],
                }

        sig_corrs = [c for c in statistical.get("significant_correlations", []) if c.get("is_significant")]
        if sig_corrs:
            c0 = sig_corrs[0]
            bullets.append(
                f"3. Leverage key statistical driver: {c0['feature_a']} and {c0['feature_b']} are strongly linked "
                f"(r={c0['pearson_r']}, p={c0['p_value']}) — optimize {c0['feature_a']} to lift {c0['feature_b']}."
            )

        recs = insights.get("recommendations", [])
        if recs:
            bullets.append(f"4. Priority action: [{recs[0]['priority']}] {recs[0]['title']} — {recs[0]['action']}")

        evidence["strategy_points"] = bullets
        response_parts.append(
            f"Based on your {analysis.detected_domain} dataset ({len(df):,} records), here is where to focus to grow {primary_metric}:\n"
            + "\n".join(bullets)
        )

    # 6. Correlation / Why questions
    if any(w in q_lower for w in ["correlat", "relationship", "driver", "impact", "why"]) and not response_parts:
        corrs = statistical.get("significant_correlations", [])[:3]
        if corrs:
            evidence["correlations"] = corrs
            c0 = corrs[0]
            response_parts.append(
                f"Strongest statistically significant driver is {c0['feature_a']} vs {c0['feature_b']} "
                f"(Pearson r={c0['pearson_r']}, p={c0['p_value']})."
            )

    # Fallback if nothing specific matched
    if not response_parts:
        response_parts.append(insights.get("executive_summary", "Analysis completed."))
        if matched_num and matched_num in (eda.get("descriptive_stats") or {}):
            st = eda["descriptive_stats"][matched_num]
            evidence["primary_metric_stats"] = st
            response_parts.append(
                f"Key stats for {matched_num}: total={st.get('sum', 0):,.2f}, avg={st.get('mean', 0):,.2f}, "
                f"min={st.get('min', 0):,.2f}, max={st.get('max', 0):,.2f}."
            )

    # Use Gemini if configured, strictly grounded in computed evidence
    if llm_service.is_available:
        prompt = (
            "You are Ready Analyst AI's Natural Language Data Analyst. Answer the user's question naturally, clearly, "
            "and concisely using ONLY the verified dataset facts below. Never fabricate numbers.\n\n"
            f"User Question: {question}\n\n"
            f"Verified Analysis: {response_parts}\n"
            f"Structured Evidence: {evidence}"
        )
        llm_answer = llm_service.generate_text(prompt)
        if llm_answer:
            return llm_answer, evidence

    return "\n\n".join(response_parts), evidence
