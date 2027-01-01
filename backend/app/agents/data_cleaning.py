from typing import Any, Dict
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.services.dataset_metrics import run_canonical_cleaning


class DataCleaningAgent(BaseAgent):
    step_number = 2
    agent_name = "DataCleaningAgent"
    task_description = "Detecting missing values, duplicates, format inconsistencies, and outliers with strict record accounting"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        original_df: pd.DataFrame = context["original_df"]
        understanding: Dict[str, Any] = context["understanding_output"]

        numerical_cols = [c for c in understanding.get("numerical_columns", []) if c in original_df.columns]
        categorical_cols = [c for c in understanding.get("categorical_columns", []) if c in original_df.columns]

        cleaned_df, data = run_canonical_cleaning(
            original_df,
            numerical_cols=numerical_cols,
            categorical_cols=categorical_cols,
        )
        context["cleaned_df"] = cleaned_df

        summary = (
            f"Reconciled {data['original_records']:,} original rows → {data['cleaned_records']:,} cleaned rows "
            f"({data['duplicates_removed']:,} duplicates detected and removed; 0 invalid rows deleted). "
            f"Detected {data['missing_values_detected']:,} missing cells "
            f"({data['native_missing_cells']:,} native + {data['null_like_tokens_converted']:,} null-like tokens), "
            f"imputed {data['cells_imputed']:,} cells ({data['total_missing_after']:,} remaining). "
            f"Quality Score: {data['data_quality_score']}/100."
        )
        reasoning = (
            "Applied canonical non-destructive cleaning on a working copy while preserving the original uploaded file. "
            "Normalized whitespace and null-like placeholder tokens before deduplication so duplicate detection and removal "
            "share one exact definition (cleaned_records = original_records - duplicates_removed), imputed missing cells "
            "with median/mode, and retained all cleaned records after non-destructive IQR outlier flagging."
        )

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=summary,
            reasoning=reasoning,
            data=data,
        )
