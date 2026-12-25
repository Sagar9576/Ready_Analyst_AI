from typing import Any, Dict, List
import numpy as np
import pandas as pd
from scipy import stats
from app.agents.base import AgentOutput, BaseAgent
from app.services.file_processor import safe_to_python


class StatisticalAnalysisAgent(BaseAgent):
    step_number = 5
    agent_name = "StatisticalAnalysisAgent"
    task_description = "Running hypothesis tests, significance checks, normality tests, and outlier analysis"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        cleaning: Dict[str, Any] = context["cleaning_output"]

        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]

        # 1. Significant correlations (Pearson r + p-value)
        significant_correlations: List[Dict[str, Any]] = []
        for i in range(min(len(numerical_cols), 8)):
            for j in range(i + 1, min(len(numerical_cols), 8)):
                c1, c2 = numerical_cols[i], numerical_cols[j]
                pair = df[[c1, c2]].apply(pd.to_numeric, errors="coerce").dropna()
                if len(pair) < 5 or pair[c1].nunique() < 2 or pair[c2].nunique() < 2:
                    continue
                r_val, p_val = stats.pearsonr(pair[c1], pair[c2])
                if not np.isnan(r_val) and not np.isnan(p_val):
                    significant_correlations.append({
                        "feature_a": c1,
                        "feature_b": c2,
                        "pearson_r": round(float(r_val), 4),
                        "p_value": round(float(p_val), 6),
                        "is_significant": bool(p_val < 0.05),
                        "interpretation": (
                            f"{'Positive' if r_val > 0 else 'Negative'} correlation "
                            f"({'statistically significant' if p_val < 0.05 else 'not significant'} at α=0.05)."
                        ),
                    })
        significant_correlations.sort(key=lambda x: abs(x["pearson_r"]), reverse=True)
        significant_correlations = significant_correlations[:8]

        # 2. Hypothesis testing (One-way ANOVA / Welch's t-test across top categorical groups)
        hypothesis_tests: List[Dict[str, Any]] = []
        if categorical_cols and numerical_cols:
            target = understanding.get("target_candidates", numerical_cols)[0]
            if target not in numerical_cols:
                target = numerical_cols[0]
            for cat in categorical_cols[:3]:
                groups = []
                group_names = []
                for name, grp in df.groupby(cat):
                    vals = pd.to_numeric(grp[target], errors="coerce").dropna()
                    if len(vals) >= 3:
                        groups.append(vals.values)
                        group_names.append(str(name))
                if len(groups) == 2:
                    stat_val, p_val = stats.ttest_ind(groups[0], groups[1], equal_var=False)
                    test_name = "Welch's t-test"
                elif 3 <= len(groups) <= 15:
                    stat_val, p_val = stats.f_oneway(*groups)
                    test_name = "One-way ANOVA"
                else:
                    continue
                if not np.isnan(stat_val) and not np.isnan(p_val):
                    hypothesis_tests.append({
                        "test": test_name,
                        "factor": cat,
                        "target": target,
                        "groups_tested": len(groups),
                        "statistic": safe_to_python(stat_val),
                        "p_value": round(float(p_val), 6),
                        "significant": bool(p_val < 0.05),
                        "conclusion": (
                            f"Statistically significant difference in {target} across {cat} groups (p={p_val:.4f})."
                            if p_val < 0.05
                            else f"No statistically significant difference in {target} across {cat} groups (p={p_val:.4f})."
                        ),
                    })

        # 3. Normality tests
        normality_tests: List[Dict[str, Any]] = []
        for col in numerical_cols[:5]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if 8 <= len(s) <= 5000:
                stat_val, p_val = stats.shapiro(s.sample(min(len(s), 500), random_state=42))
                normality_tests.append({
                    "column": col,
                    "test": "Shapiro-Wilk",
                    "p_value": round(float(p_val), 6),
                    "is_normal": bool(p_val >= 0.05),
                })

        # 4. Statistical limitations
        limitations: List[str] = [
            "Statistical correlations indicate association, not causal proof.",
        ]
        if len(df) < 100:
            limitations.append(f"Small sample size (n={len(df)}) reduces statistical power and generalizability.")
        if cleaning.get("missing_percent", 0) > 5:
            limitations.append(
                f"Original dataset had {cleaning['missing_percent']}% missing values; imputation may slightly reduce variance."
            )
        non_normal = [n["column"] for n in normality_tests if not n["is_normal"]]
        if non_normal:
            limitations.append(
                f"Non-normal distributions detected in {', '.join(non_normal[:3])}; parametric p-values should be interpreted with caution."
            )

        sig_count = sum(1 for c in significant_correlations if c["is_significant"])
        sig_hyp = sum(1 for h in hypothesis_tests if h["significant"])

        summary = (
            f"Executed {len(significant_correlations)} correlation tests ({sig_count} significant at α=0.05) "
            f"and {len(hypothesis_tests)} group hypothesis tests ({sig_hyp} significant)."
        )
        reasoning = (
            "Applied Pearson correlation significance testing, Welch's t-test / One-way ANOVA across categorical segments, "
            "and Shapiro-Wilk normality diagnostics, documenting methodological limitations transparently."
        )

        data = {
            "significant_correlations": significant_correlations,
            "hypothesis_tests": hypothesis_tests,
            "normality_tests": normality_tests,
            "outlier_summary": cleaning.get("outliers_detected", {}),
            "limitations": limitations,
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
