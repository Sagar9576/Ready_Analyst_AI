"""Consolidated high-efficiency agents that merge the 7-stage lifecycle into 4 cost-optimized agents."""
from typing import Any, Dict
from app.agents.base import AgentOutput, BaseAgent
from app.agents.data_cleaning import DataCleaningAgent
from app.agents.data_transformation import DataTransformationAgent
from app.agents.data_understanding import DataUnderstandingAgent
from app.agents.eda_agent import EDAAgent
from app.agents.statistical_analysis import StatisticalAnalysisAgent


class DataPrepAgent(BaseAgent):
    """Agent 1: Combines Data Understanding, Data Cleaning, and Data Transformation in one pass."""
    step_number = 1
    agent_name = "DataPrepAgent"
    task_description = "Profiling schema, cleaning missing/duplicate/outlier values, and engineering features"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        u_out = DataUnderstandingAgent().run(context)
        context["understanding_output"] = u_out.data

        c_out = DataCleaningAgent().run(context)
        context["cleaning_output"] = c_out.data

        t_out = DataTransformationAgent().run(context)
        context["transformation_output"] = t_out.data

        summary = (
            f"Domain: {u_out.data.get('detected_domain')} | "
            f"{u_out.data.get('row_count', 0):,}→{c_out.data.get('rows_after', 0):,} rows | "
            f"Quality {c_out.data.get('data_quality_score')}/100 | "
            f"{len(t_out.data.get('transformations', []))} transformations applied."
        )
        reasoning = (
            "Consolidated schema understanding, non-destructive cleaning (median/mode imputation, deduplication, IQR flagging), "
            "and datetime/ratio feature engineering into a single DataFrame pass to minimize memory and compute overhead."
        )
        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data={
                "understanding_output": u_out.data,
                "cleaning_output": c_out.data,
                "transformation_output": t_out.data,
            },
        )


class AnalyticsStatsAgent(BaseAgent):
    """Agent 2: Combines Exploratory Data Analysis (EDA) and Statistical Hypothesis Testing in one pass."""
    step_number = 2
    agent_name = "AnalyticsStatsAgent"
    task_description = "Computing descriptive statistics, distributions, correlations, and hypothesis tests"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        eda_out = EDAAgent().run(context)
        context["eda_output"] = eda_out.data

        stat_out = StatisticalAnalysisAgent().run(context)
        context["statistical_output"] = stat_out.data

        summary = f"{eda_out.summary} {stat_out.summary}"
        reasoning = (
            "Combined descriptive statistics, distributions, correlations, time trends, Pearson significance, "
            "Welch's t-test / One-way ANOVA, and Shapiro-Wilk normality checks in one analytical pass."
        )
        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data={
                "eda_output": eda_out.data,
                "statistical_output": stat_out.data,
            },
        )
