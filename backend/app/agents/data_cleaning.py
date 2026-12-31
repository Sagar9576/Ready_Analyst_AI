from typing import Any, Dict, List
import numpy as np
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent


class DataCleaningAgent(BaseAgent):
    step_number = 2
    agent_name = "DataCleaningAgent"
    task_description = "Detecting missing values, duplicates, format inconsistencies, and outliers with strict record accounting"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        original_df: pd.DataFrame = context["original_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        df = original_df.copy()

        n_rows_before, n_cols = df.shape
        total_cells = max(n_rows_before * n_cols, 1)

        # 1. Exact raw missing values and raw duplicates BEFORE normalization
        raw_missing_cells = int(df.isna().sum().sum())
        exact_duplicates_raw = int(df.duplicated().sum())

        actions_applied: List[Dict[str, Any]] = []
        audit_log: List[Dict[str, Any]] = []

        # 2. Strip whitespace & normalize placeholder null tokens
        inconsistent_format_cols: List[str] = []
        normalized_null_tokens_converted = 0
        for col in df.select_dtypes(include=["object"]).columns:
            before_na = int(df[col].isna().sum())
            before_vals = df[col].astype(str)
            trimmed = df[col].apply(lambda x: x.strip() if isinstance(x, str) else x)
            trimmed = trimmed.replace({
                "": np.nan, "null": np.nan, "NULL": np.nan, "N/A": np.nan,
                "n/a": np.nan, "None": np.nan, "nan": np.nan, "NaN": np.nan, "-": np.nan,
            })
            after_na = int(trimmed.isna().sum())
            if not trimmed.astype(str).equals(before_vals):
                inconsistent_format_cols.append(str(col))
                normalized_null_tokens_converted += max(0, after_na - before_na)
                df[col] = trimmed

        if inconsistent_format_cols:
            msg = f"Normalized whitespace and {normalized_null_tokens_converted:,} placeholder null tokens across {len(inconsistent_format_cols)} columns."
            actions_applied.append({"action": "Standardize text & null tokens", "columns": inconsistent_format_cols[:15], "impact": msg})
            audit_log.append({
                "operation": "Standardize text & null tokens",
                "affected_records": normalized_null_tokens_converted,
                "records_removed": 0,
                "notes": msg,
            })

        # Recompute missing values after placeholder token normalization
        missing_by_col = {str(col): int(df[col].isna().sum()) for col in df.columns if df[col].isna().sum() > 0}
        total_missing_before = int(sum(missing_by_col.values()))
        missing_pct = round((total_missing_before / total_cells) * 100, 2)

        # 3. Exact duplicate removal (accounting for BOTH raw duplicates and duplicates revealed after text normalization)
        total_duplicates_after_norm = int(df.duplicated().sum())
        normalized_duplicates_additional = max(0, total_duplicates_after_norm - exact_duplicates_raw)
        if total_duplicates_after_norm > 0:
            df = df.drop_duplicates().reset_index(drop=True)
            msg = (
                f"Removed {total_duplicates_after_norm:,} duplicate rows "
                f"({exact_duplicates_raw:,} exact raw duplicates + {normalized_duplicates_additional:,} exposed after text normalization)."
            )
            actions_applied.append({"action": "Remove duplicate rows", "columns": ["all"], "impact": msg})
            audit_log.append({
                "operation": "Remove duplicate rows",
                "affected_records": total_duplicates_after_norm,
                "records_removed": total_duplicates_after_norm,
                "notes": msg,
            })

        # 4. Impute missing values and track exact rows & cells affected
        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]

        rows_with_any_na_before_impute = int(df.isna().any(axis=1).sum())
        cells_imputed_num = 0
        imputed_num: List[str] = []
        for col in numerical_cols:
            na_cnt = int(df[col].isna().sum())
            if na_cnt > 0:
                median_val = pd.to_numeric(df[col], errors="coerce").median()
                if pd.notna(median_val):
                    df[col] = pd.to_numeric(df[col], errors="coerce").fillna(median_val)
                    imputed_num.append(col)
                    cells_imputed_num += na_cnt

        if imputed_num:
            msg = f"Imputed {cells_imputed_num:,} numerical missing cells with column median across {len(imputed_num)} columns."
            actions_applied.append({"action": "Median imputation (numerical)", "columns": imputed_num[:15], "impact": msg})
            audit_log.append({
                "operation": "Median imputation (numerical)",
                "affected_records": cells_imputed_num,
                "records_removed": 0,
                "notes": msg,
            })

        cells_imputed_cat = 0
        imputed_cat: List[str] = []
        for col in categorical_cols:
            na_cnt = int(df[col].isna().sum())
            if na_cnt > 0:
                mode_series = df[col].mode(dropna=True)
                fill_val = mode_series.iloc[0] if len(mode_series) > 0 else "Unknown"
                df[col] = df[col].fillna(fill_val)
                imputed_cat.append(col)
                cells_imputed_cat += na_cnt

        if imputed_cat:
            msg = f"Imputed {cells_imputed_cat:,} categorical missing cells with column mode across {len(imputed_cat)} columns."
            actions_applied.append({"action": "Mode imputation (categorical)", "columns": imputed_cat[:15], "impact": msg})
            audit_log.append({
                "operation": "Mode imputation (categorical)",
                "affected_records": cells_imputed_cat,
                "records_removed": 0,
                "notes": msg,
            })

        # 5. Outlier detection via IQR (flagged ONLY — zero records deleted for outliers!)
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

        if total_outliers > 0:
            audit_log.append({
                "operation": "IQR Outlier Flagging (Non-Destructive)",
                "affected_records": total_outliers,
                "records_removed": 0,
                "notes": f"Flagged {total_outliers:,} outlier values across {len(outliers_detected)} numerical columns; all {len(df):,} rows retained.",
            })

        # 6. Data Quality Score (documented transparent formula, 0–100)
        dup_pct = round((total_duplicates_after_norm / max(n_rows_before, 1)) * 100, 2)
        outlier_pct = round((total_outliers / max(total_cells, 1)) * 100, 2)
        quality_score = max(
            0.0,
            min(100.0, round(100.0 - (missing_pct * 1.8) - (dup_pct * 1.5) - (outlier_pct * 0.8), 1)),
        )

        total_missing_after = int(df.isna().sum().sum())
        invalid_records_removed = 0
        rows_after = int(len(df))
        assert n_rows_before - total_duplicates_after_norm - invalid_records_removed == rows_after

        context["cleaned_df"] = df

        summary = (
            f"Reconciled {n_rows_before:,} raw rows → {rows_after:,} cleaned rows "
            f"({total_duplicates_after_norm:,} duplicates removed: {exact_duplicates_raw:,} exact + {normalized_duplicates_additional:,} after text normalization; "
            f"0 invalid rows deleted). Imputed {cells_imputed_num + cells_imputed_cat:,} missing cells "
            f"({total_missing_after:,} remaining in non-numeric/date/text columns). Quality Score: {quality_score}/100."
        )
        reasoning = (
            "Applied non-destructive cleaning on a working copy while preserving the original uploaded file. "
            "Accounted for every single removed record (raw exact duplicates + normalization-revealed duplicates), "
            "used median/mode imputation, and retained all records after IQR outlier flagging."
        )

        data = {
            "rows_before": n_rows_before,
            "rows_after": rows_after,
            "exact_duplicates_raw": exact_duplicates_raw,
            "normalized_duplicates_additional": normalized_duplicates_additional,
            "duplicate_count": total_duplicates_after_norm,
            "invalid_records_removed": invalid_records_removed,
            "records_retained_after_outliers": rows_after,
            "records_affected_by_imputation": rows_with_any_na_before_impute,
            "cells_imputed": cells_imputed_num + cells_imputed_cat,
            "raw_missing_cells": raw_missing_cells,
            "normalized_null_tokens_converted": normalized_null_tokens_converted,
            "total_missing_before": total_missing_before,
            "total_missing_after": total_missing_after,
            "missing_percent": missing_pct,
            "duplicate_percent": dup_pct,
            "outlier_percent": outlier_pct,
            "missing_by_column": missing_by_col,
            "inconsistent_format_columns": inconsistent_format_cols,
            "outliers_detected": outliers_detected,
            "total_outliers": total_outliers,
            "data_quality_score": quality_score,
            "quality_formula": "max(0, min(100, 100 - (missing_pct * 1.8) - (duplicate_pct * 1.5) - (outlier_pct * 0.8)))",
            "actions_applied": actions_applied,
            "audit_log": audit_log,
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
