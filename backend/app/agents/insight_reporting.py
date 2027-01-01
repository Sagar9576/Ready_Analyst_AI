from typing import Any, Dict, List
from app.agents.base import AgentOutput, BaseAgent
from app.services.llm_service import llm_service


class InsightReportingAgent(BaseAgent):
    step_number = 7
    agent_name = "InsightReportingAgent"
    task_description = "Synthesizing executive summary, business insights, risks, and recommendations"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        understanding = context["understanding_output"]
        cleaning = context["cleaning_output"]
        eda = context["eda_output"]
        statistical = context["statistical_output"]

        domain = understanding.get("detected_domain", "General Analytics")
        row_count = understanding.get("row_count", 0)
        col_count = understanding.get("column_count", 0)
        quality_score = cleaning.get("data_quality_score", 0.0)

        # Deterministic, 100% data-grounded findings
        key_findings: List[Dict[str, str]] = []
        opportunities: List[str] = []
        risks: List[str] = []
        recommendations: List[Dict[str, str]] = []

        # Trend insight
        trend = eda.get("time_trends") or {}
        if trend.get("points"):
            direction = trend["direction"]
            pct = trend["overall_change_pct"]
            metric = trend["metric"]
            key_findings.append({
                "title": f"{metric} shows a {direction} trend ({pct:+.1f}%)",
                "category": "positive" if pct > 0 else ("negative" if pct < 0 else "neutral"),
                "detail": f"Across {len(trend['points'])} observed periods, {metric} moved by {pct:+.1f}% from start to end.",
            })
            if pct > 5:
                opportunities.append(f"Capitalize on upward momentum in {metric} (+{pct:.1f}%) by allocating resources to top-performing periods and segments.")
            elif pct < -5:
                risks.append(f"Sustained decline in {metric} ({pct:.1f}%) requires immediate root-cause investigation.")

        # Correlation insight
        sig_corrs = [c for c in statistical.get("significant_correlations", []) if c.get("is_significant")]
        if sig_corrs:
            top = sig_corrs[0]
            key_findings.append({
                "title": f"Significant link between {top['feature_a']} and {top['feature_b']} (r={top['pearson_r']})",
                "category": "pattern",
                "detail": f"Pearson r={top['pearson_r']} (p={top['p_value']}) indicates a statistically significant relationship.",
            })
            opportunities.append(
                f"Leverage the strong relationship between {top['feature_a']} and {top['feature_b']} for predictive forecasting and targeting."
            )

        # Hypothesis test insight
        sig_hyps = [h for h in statistical.get("hypothesis_tests", []) if h.get("significant")]
        if sig_hyps:
            h = sig_hyps[0]
            key_findings.append({
                "title": f"{h['factor']} significantly drives {h['target']} variation",
                "category": "pattern",
                "detail": h["conclusion"],
            })
            recommendations.append({
                "title": f"Segment strategy by {h['factor']}",
                "priority": "High",
                "impact": f"High impact on {h['target']}",
                "action": f"Tailor operational and pricing decisions by {h['factor']} since {h['test']} confirmed significant performance differences (p={h['p_value']}).",
            })

        # Data quality & outlier insights
        if cleaning.get("total_missing_before", 0) > 0 or cleaning.get("duplicate_count", 0) > 0:
            risks.append(
                f"Source data contained {cleaning['total_missing_before']:,} missing values and {cleaning['duplicate_count']:,} duplicates (Quality Score: {quality_score}/100)."
            )
            recommendations.append({
                "title": "Enforce upstream data validation",
                "priority": "Medium",
                "impact": "Improves reliability of automated reporting",
                "action": "Add schema and non-null validation rules at data ingestion to eliminate missing values and duplicate entries.",
            })

        if cleaning.get("total_outliers", 0) > 0:
            top_outlier_col = next(iter(cleaning.get("outliers_detected", {})), None)
            if top_outlier_col:
                key_findings.append({
                    "title": f"Anomalies detected in {top_outlier_col} ({cleaning['outliers_detected'][top_outlier_col]} outliers)",
                    "category": "anomaly",
                    "detail": f"IQR analysis flagged {cleaning['total_outliers']:,} total outlier values across numerical columns.",
                })
                risks.append(f"Extreme values in {top_outlier_col} may skew averages and indicate either VIP accounts or data entry errors.")

        if not recommendations:
            recommendations.append({
                "title": "Establish continuous KPI monitoring",
                "priority": "High",
                "impact": "Proactive trend detection",
                "action": f"Track primary {domain} KPIs on a recurring schedule using Ready Analyst AI to detect shifts early.",
            })
        if not opportunities:
            target_candidates = understanding.get("target_candidates") or ["key outcomes"]
            opportunities.append(
                f"Use the cleaned {row_count:,}-row dataset to build predictive models for {target_candidates[0]}."
            )

        executive_summary = (
            f"Ready Analyst AI completed a 7-stage autonomous analysis of this {domain} dataset "
            f"({row_count:,} records, {col_count} columns, Data Quality Score {quality_score}/100). "
            f"The analysis uncovered {len(key_findings)} key findings, {len(sig_corrs)} statistically significant correlations, "
            f"and {len(recommendations)} prioritized recommendations."
        )

        # Optional Gemini LLM polish grounded strictly in computed facts
        if llm_service.is_available:
            prompt = (
                "You are InsightReportingAgent. Write a crisp 3-sentence executive summary using ONLY the facts below. "
                "Do not invent any numbers.\n"
                f"Domain: {domain}, Rows: {row_count}, Columns: {col_count}, Quality Score: {quality_score}/100\n"
                f"Findings: {key_findings}\n"
                f"Risks: {risks}\n"
                f"Recommendations: {recommendations}"
            )
            llm_summary = llm_service.generate_text(prompt)
            if llm_summary:
                executive_summary = llm_summary

        data = {
            "executive_summary": executive_summary,
            "key_findings": key_findings,
            "opportunities": opportunities,
            "risks": risks,
            "recommendations": recommendations,
            "statistical_limitations": statistical.get("limitations", []),
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=executive_summary,
            reasoning="Synthesized deterministic outputs from Understanding, Cleaning, EDA, and Statistical agents into executive insights without fabricating metrics.",
            data=data,
        )
