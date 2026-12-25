from typing import Any, Dict, List
import numpy as np
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent


class DataCleaningAgent(BaseAgent):
    step_number = 2
    agent_name = "DataCleaningAgent"
    task_description = "Detecting missing values, duplicates, format inconsistencies, and outliers"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        original_df: pd.DataFrame = context["original_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        df = original_df.copy()

        n_rows_before, n_cols = df.shape
        total_cells = max(n_rows_before * n_cols, 1)

        # 1. Missing values before cleaning
        missing_by_col = {str(col): int(df[col].isna().sum()) for col in df.columns if df[col].isna().sum() > 0}
        total_missing_before = int(sum(missing_by_col.values()))
        missing_pct = round((total_missing_before / total_cells) * 100, 2)

        # 2. Duplicate records
        duplicate_count = int(df.duplicated().sum())

        actions_applied: List[Dict[str, Any]] = []

        # Strip whitespace & normalize empty strings in object columns
        inconsistent_format_cols: List[str] = []
        for col in df.select_dtypes(include=["object"]).columns:
            before_vals = df[col].astype(str)
            trimmed = df[col].apply(lambda x: x.strip() if isinstance(x, str) else x)
            trimmed = trimmed.replace({"": np.nan, "null": np.nan, "NULL": np.nan, "N/A": np.nan, "n/a": np.nan, "None": np.nan})
            if not trimmed.astype(str).equals(before_vals):
                inconsistent_format_cols.append(str(col))
                df[col] = trimmed

        if inconsistent_format_cols:
            actions_applied.append({
                "action": "Standardize text & null tokens",
                "columns": inconsistent_format_cols,
                "impact": f"Normalized whitespace and placeholder nulls across {len(inconsistent_format_cols)} columns.",
            })

        # Remove exact duplicates
        if duplicate_count > 0:
            df = df.drop_duplicates().reset_index(drop=True)
            actions_applied.append({
                "action": "Remove duplicate rows",
                "columns": ["all"],
                "impact": f"Removed {duplicate_count:,} exact duplicate records.",
            })

        # Impute missing values
        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]

        imputed_num: List[str] = []
        for col in numerical_cols:
            if df[col].isna().any():
                median_val = df[col].median()
                if pd.notna(median_val):
                    df[col] = df[col].fillna(median_val)
                    imputed_num.append(col)

        if imputed_num:
            actions_applied.append({
                "action": "Median imputation (numerical)",
                "columns": imputed_num,
                "impact": f"Imputed missing values with column median for {len(imputed_num)} numerical features.",
            })

        imputed_cat: List[str] = []
        for col in categorical_cols:
            if df[col].isna().any():
                mode_series = df[col].mode(dropna=True)
                fill_val = mode_series.iloc[0] if len(mode_series) > 0 else "Unknown"
                df[col] = df[col].fillna(fill_val)
                imputed_cat.append(col)

        if imputed_cat:
            actions_applied.append({
                "action": "Mode imputation (categorical)",
                "columns": imputed_cat,
                "impact": f"Filled missing categories with most frequent value in {len(imputed_cat)} columns.",
            })

        # Outlier detection via IQR (flag & record; do not blindly drop valid business extremes)
        outliers_detected: Dict[str, int] = {}
        total_outliers = 0
        for col in numerical_cols:
            series = pd.to_numeric(df[col], errors="coerce").dropna()
            if len(series) < 10:
                continue
            q1 = series.quantile(0.25)
            q3 = series.quantile(0.75)
            iqr = q3 - q1
            if iqr > 0:
                lower = q1 - 1.5 * iqr
                upper = q3 + 1.5 * iqr
                count = int(((series < lower) | (series > upper)).sum())
                if count > 0:
                    outliers_detected[col] = count
                    total_outliers += count

        # Data Quality Score (0 - 100)
        dup_pct = (duplicate_count / max(n_rows_before, 1)) * 100
        outlier_pct = (total_outliers / max(total_cells, 1)) * 100
        quality_score = max(
            0.0,
            min(100.0, round(100.0 - (missing_pct * 1.8) - (dup_pct * 1.5) - (outlier_pct * 0.8), 1)),
        )

        total_missing_after = int(df.isna().sum().sum())
        context["cleaned_df"] = df

        summary = (
            f"Identified {total_missing_before:,} missing values ({missing_pct}%), {duplicate_count:,} duplicates, "
            f"and {total_outliers:,} IQR outliers. Cleaned dataset retains {len(df):,} rows with a "
            f"Data Quality Score of {quality_score}/100."
        )
        reasoning = (
            "Applied non-destructive cleaning on a working copy while preserving the original uploaded file. "
            "Used median imputation for numerical columns to resist skew, mode imputation for categorical columns, "
            "and preserved outliers with statistical flags so downstream business anomaly analysis remains accurate."
        )

        data = {
            "rows_before": n_rows_before,
            "rows_after": len(df),
            "total_missing_before": total_missing_before,
            "total_missing_after": total_missing_after,
            "missing_percent": missing_pct,
            "missing_by_column": missing_by_col,
            "duplicate_count": duplicate_count,
            "inconsistent_format_columns": inconsistent_format_cols,
            "outliers_detected": outliers_detected,
            "total_outliers": total_outliers,
            "data_quality_score": quality_score,
            "actions_applied": actions_applied,
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
