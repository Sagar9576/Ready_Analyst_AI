from typing import Any, Dict, List
import numpy as np
import pandas as pd
from scipy import stats
from app.agents.base import AgentOutput, BaseAgent
from app.agents.eda_agent import is_business_metric_column
from app.services.file_processor import safe_to_python


class StatisticalAnalysisAgent(BaseAgent):
    step_number = 5
    agent_name = "StatisticalAnalysisAgent"
    task_description = "Running hypothesis tests with sample sizes, effect sizes, and practical vs statistical significance"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["transformed_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        cleaning: Dict[str, Any] = context["cleaning_output"]

        all_num = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        numerical_cols = [c for c in all_num if is_business_metric_column(c)] or all_num
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]

        # 1. Significant correlations (Pearson r + p-value + sample size + practical significance)
        significant_correlations: List[Dict[str, Any]] = []
        for i in range(min(len(numerical_cols), 8)):
            for j in range(i + 1, min(len(numerical_cols), 8)):
                c1, c2 = numerical_cols[i], numerical_cols[j]
                pair = df[[c1, c2]].apply(pd.to_numeric, errors="coerce").dropna()
                if len(pair) < 5 or pair[c1].nunique() < 2 or pair[c2].nunique() < 2:
                    continue
                r_val, p_val = stats.pearsonr(pair[c1], pair[c2])
                if not np.isnan(r_val) and not np.isnan(p_val):
                    abs_r = abs(float(r_val))
                    strength = "Strong" if abs_r >= 0.7 else ("Moderate" if abs_r >= 0.3 else "Weak")
                    stat_sig = bool(p_val < 0.05)
                    prac_sig = bool(stat_sig and abs_r >= 0.3)
                    significant_correlations.append({
                        "feature_a": c1,
                        "feature_b": c2,
                        "sample_size": int(len(pair)),
                        "pearson_r": round(float(r_val), 4),
                        "p_value": round(float(p_val), 6),
                        "strength": strength,
                        "is_significant": stat_sig,
                        "is_practically_significant": prac_sig,
                        "interpretation": (
                            f"{strength} {'positive' if r_val > 0 else 'negative'} correlation (r={r_val:.3f}, p={p_val:.4f}, n={len(pair)}). "
                            + (
                                "Statistically and practically meaningful; does not prove causation."
                                if prac_sig
                                else ("Statistically significant due to sample size, but effect size is weak—avoid actioning alone." if stat_sig else "Not statistically significant.")
                            )
                        ),
                    })
        significant_correlations.sort(key=lambda x: abs(x["pearson_r"]), reverse=True)
        significant_correlations = significant_correlations[:8]

        # 2. Hypothesis testing (One-way ANOVA / Welch's t-test)
        hypothesis_tests: List[Dict[str, Any]] = []
        if categorical_cols and numerical_cols:
            targets = [c for c in understanding.get("target_candidates", []) if c in numerical_cols]
            target = targets[0] if targets else numerical_cols[0]
            for cat in categorical_cols[:3]:
                groups = []
                for _, grp in df.groupby(cat):
                    vals = pd.to_numeric(grp[target], errors="coerce").dropna()
                    if len(vals) >= 3:
                        groups.append(vals.values)
                if len(groups) == 2:
                    stat_val, p_val = stats.ttest_ind(groups[0], groups[1], equal_var=False)
                    test_name = "Welch's t-test"
                elif 3 <= len(groups) <= 15:
                    stat_val, p_val = stats.f_oneway(*groups)
                    test_name = "One-way ANOVA"
                else:
                    continue
                if not np.isnan(stat_val) and not np.isnan(p_val):
                    total_n = int(sum(len(g) for g in groups))
                    hypothesis_tests.append({
                        "test": test_name,
                        "factor": cat,
                        "target": target,
                        "sample_size": total_n,
                        "groups_tested": len(groups),
                        "statistic": safe_to_python(stat_val),
                        "p_value": round(float(p_val), 6),
                        "significant": bool(p_val < 0.05),
                        "conclusion": (
                            f"Statistically significant difference in {target} across {cat} groups (p={p_val:.4f}, n={total_n})."
                            if p_val < 0.05
                            else f"No statistically significant difference in {target} across {cat} groups (p={p_val:.4f}, n={total_n})."
                        ),
                    })

        # 3. Normality tests
        normality_tests: List[Dict[str, Any]] = []
        for col in numerical_cols[:5]:
            s = pd.to_numeric(df[col], errors="coerce").dropna()
            if 8 <= len(s) <= 5000:
                sample_n = min(len(s), 500)
                _, p_val = stats.shapiro(s.sample(sample_n, random_state=42))
                normality_tests.append({
                    "column": col,
                    "test": "Shapiro-Wilk",
                    "sample_size": sample_n,
                    "p_value": round(float(p_val), 6),
                    "is_normal": bool(p_val >= 0.05),
                })

        # 4. Statistical limitations
        limitations: List[str] = [
            "Statistical correlations indicate association, not causal proof.",
            "Large sample sizes can produce p < 0.05 even for weak (|r| < 0.3) relationships; always evaluate practical effect size before taking business action.",
        ]
        if len(df) < 100:
            limitations.append(f"Small sample size (n={len(df)}) reduces statistical power and generalizability.")
        if cleaning.get("missing_percent", 0) > 5:
            limitations.append(
                f"Original dataset had {cleaning['missing_percent']}% missing values; median/mode imputation may slightly reduce variance."
            )

        sig_count = sum(1 for c in significant_correlations if c["is_significant"])
        prac_count = sum(1 for c in significant_correlations if c["is_practically_significant"])
        sig_hyp = sum(1 for h in hypothesis_tests if h["significant"])

        summary = (
            f"Executed {len(significant_correlations)} correlation tests ({sig_count} statistically significant, "
            f"{prac_count} practically meaningful |r|≥0.3) and {len(hypothesis_tests)} group hypothesis tests ({sig_hyp} significant)."
        )
        reasoning = (
            "Evaluated Pearson r, p-values, sample sizes (n), and practical effect-size thresholds (Weak <0.3, Moderate 0.3–0.69, Strong ≥0.7) "
            "on semantic business metrics only, separating statistical significance from business actionability."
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
