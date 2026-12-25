from typing import Any, Dict, List
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler
from app.agents.base import AgentOutput, BaseAgent


class DataTransformationAgent(BaseAgent):
    step_number = 3
    agent_name = "DataTransformationAgent"
    task_description = "Parsing dates, engineering features, encoding categoricals, and scaling numerics"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        cleaned_df: pd.DataFrame = context["cleaned_df"]
        understanding: Dict[str, Any] = context["understanding_output"]
        df = cleaned_df.copy()

        transformations: List[Dict[str, Any]] = []
        engineered_features: List[str] = []

        # 1. Convert date columns and extract calendar features
        date_cols = [c for c in understanding.get("date_columns", []) if c in df.columns]
        parsed_dates: List[str] = []
        for col in date_cols:
            parsed = pd.to_datetime(df[col], errors="coerce")
            if parsed.notna().mean() >= 0.7:
                df[col] = parsed
                parsed_dates.append(col)
                df[f"{col}_year"] = parsed.dt.year
                df[f"{col}_month"] = parsed.dt.to_period("M").astype(str)
                engineered_features.extend([f"{col}_year", f"{col}_month"])
                transformations.append({
                    "type": "datetime_parsing",
                    "column": col,
                    "details": f"Parsed '{col}' to datetime and derived '{col}_year' and '{col}_month' for trend aggregation.",
                })

        # 2. Domain-aware feature engineering (e.g., profit margin if revenue & profit exist)
        lower_map = {c.lower(): c for c in df.columns}
        rev_col = next((lower_map[k] for k in lower_map if any(w in k for w in ["revenue", "sales"]) and pd.api.types.is_numeric_dtype(df[lower_map[k]])), None)
        prof_col = next((lower_map[k] for k in lower_map if "profit" in k and pd.api.types.is_numeric_dtype(df[lower_map[k]])), None)
        if rev_col and prof_col and "profit_margin_pct" not in df.columns:
            denom = df[rev_col].replace(0, np.nan)
            df["profit_margin_pct"] = ((df[prof_col] / denom) * 100).round(2)
            engineered_features.append("profit_margin_pct")
            transformations.append({
                "type": "feature_engineering",
                "column": "profit_margin_pct",
                "details": f"Derived profit_margin_pct = ({prof_col} / {rev_col}) * 100.",
            })

        # 3. Encoding metadata for low-cardinality categoricals (avoid bloating table unnecessarily)
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
        encoded_cols: List[str] = []
        for col in categorical_cols:
            n_unique = int(df[col].nunique())
            if 2 <= n_unique <= 12:
                encoded_cols.append(col)
                transformations.append({
                    "type": "categorical_encoding_ready",
                    "column": col,
                    "details": f"Validated '{col}' ({n_unique} categories) for one-hot / group-by encoding.",
                })

        # 4. Standardization check for skewed / high-variance numerical features
        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
        scaled_cols: List[str] = []
        if numerical_cols:
            numeric_frame = df[numerical_cols].apply(pd.to_numeric, errors="coerce").fillna(0)
            stds = numeric_frame.std()
            high_scale_cols = [c for c in numerical_cols if stds.get(c, 0) > 100]
            if high_scale_cols:
                scaler = StandardScaler()
                scaled_vals = scaler.fit_transform(numeric_frame[high_scale_cols])
                for idx, col in enumerate(high_scale_cols):
                    df[f"{col}_zscore"] = np.round(scaled_vals[:, idx], 4)
                    scaled_cols.append(col)
                transformations.append({
                    "type": "standardization",
                    "column": ", ".join(high_scale_cols),
                    "details": f"Generated Z-score standardized features for {len(high_scale_cols)} high-variance numerical columns.",
                })

        context["transformed_df"] = df

        summary = (
            f"Completed {len(transformations)} transformations: parsed {len(parsed_dates)} date fields, "
            f"engineered {len(engineered_features)} new features, and prepared {len(scaled_cols)} standardized metrics."
        )
        reasoning = (
            "Applied only transformations that add analytical value—datetime decomposition for trend charts, "
            "business ratio engineering where applicable, and Z-score standardization for high-variance metrics "
            "while keeping original cleaned columns intact for interpretability."
        )

        data = {
            "parsed_date_columns": parsed_dates,
            "engineered_features": engineered_features,
            "encoded_categorical_columns": encoded_cols,
            "standardized_columns": scaled_cols,
            "transformations": transformations,
            "final_column_count": len(df.columns),
        }

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
