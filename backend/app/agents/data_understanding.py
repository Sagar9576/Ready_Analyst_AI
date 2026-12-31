from typing import Any, Dict, List
import pandas as pd
from app.agents.base import AgentOutput, BaseAgent
from app.services.file_processor import safe_to_python
from app.services.llm_service import llm_service

DOMAIN_KEYWORDS = {
    "HR Analytics": ["employee", "attrition", "salary", "department", "tenure", "hire", "satisfaction", "headcount", "performance_rating", "job_role", "age_group"],
    "E-Commerce Analytics": ["repeat", "cac", "cart", "checkout", "acquisition", "retention", "brand", "city_tier", "welcome_offer", "order_type", "aov"],
    "Sales Analytics": ["sales", "revenue", "order", "product", "customer", "region", "profit", "discount", "quantity", "sku", "price", "store"],
    "Railway & Transportation": ["train", "booking", "occupancy", "route", "passenger", "station", "cancellation", "fare", "coach", "pnr", "irctc"],
    "Healthcare Analytics": ["patient", "diagnosis", "hospital", "admission", "recovered", "deaths", "confirmed", "vaccination", "waiting_time", "clinic", "bmi", "blood"],
    "Entertainment & Media": ["movie", "tv_show", "genre", "release_year", "rating", "duration", "director", "cast", "netflix", "streaming", "episodes", "title"],
    "Sports & Cricket": ["match", "runs", "wicket", "batsman", "bowler", "striker", "venue", "fours", "sixes", "innings", "tournament", "team", "overs"],
    "Finance & Accounting": ["expense", "income", "balance", "cash", "asset", "liability", "margin", "ebitda", "tax", "budget", "ledger", "invoice"],
    "Education & Student Performance": ["student", "grade", "mark", "score", "attendance", "subject", "course", "exam", "gpa", "class", "school"],
    "Marketing & Growth": ["campaign", "click", "impression", "conversion", "ctr", "cpc", "channel", "lead", "funnel", "ad_spend"],
}


class DataUnderstandingAgent(BaseAgent):
    step_number = 1
    agent_name = "DataUnderstandingAgent"
    task_description = "Profiling schema, column types, domain, identifiers, and target candidates"

    def _detect_domain(self, columns: List[str]) -> str:
        col_text = " ".join(c.lower() for c in columns)
        best_domain = "General Analytics"
        best_hits = 0
        for domain, keywords in DOMAIN_KEYWORDS.items():
            hits = sum(1 for kw in keywords if kw in col_text)
            if hits > best_hits:
                best_hits = hits
                best_domain = domain
        return best_domain if best_hits >= 2 else "General Analytics"

    def _infer_column_role(self, series: pd.Series, col_name: str, n_rows: int) -> Dict[str, Any]:
        non_null = series.dropna()
        n_unique = int(non_null.nunique())
        null_count = int(series.isna().sum())
        null_pct = round((null_count / max(n_rows, 1)) * 100, 2)
        lower_name = col_name.lower()

        # Detect date column
        is_date = False
        if pd.api.types.is_datetime64_any_dtype(series):
            is_date = True
        elif series.dtype == object and len(non_null) > 0:
            if any(k in lower_name for k in ["date", "time", "timestamp", "created", "updated", "month", "year"]):
                sample = non_null.head(50)
                parsed = pd.to_datetime(sample, errors="coerce")
                if parsed.notna().mean() >= 0.7:
                    is_date = True

        if is_date:
            semantic_type = "datetime"
        elif pd.api.types.is_bool_dtype(series):
            semantic_type = "boolean"
        elif pd.api.types.is_numeric_dtype(series):
            semantic_type = "numerical"
        else:
            avg_len = non_null.astype(str).str.len().mean() if len(non_null) > 0 else 0
            if n_unique <= max(30, int(n_rows * 0.25)) and avg_len < 60:
                semantic_type = "categorical"
            else:
                semantic_type = "text"

        is_identifier = (
            (n_unique == n_rows and n_rows > 10 and (semantic_type in ("text", "categorical") or "id" in lower_name))
            or lower_name.endswith("_id")
            or lower_name == "id"
        )

        sample_values = [safe_to_python(v) for v in non_null.head(3).tolist()]
        return {
            "name": col_name,
            "dtype": str(series.dtype),
            "semantic_type": semantic_type,
            "null_count": null_count,
            "null_percent": null_pct,
            "unique_count": n_unique,
            "is_identifier": is_identifier,
            "sample_values": sample_values,
            "description": f"{semantic_type.capitalize()} feature with {n_unique:,} unique values ({null_pct}% missing).",
        }

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        df: pd.DataFrame = context["original_df"]
        n_rows, n_cols = df.shape
        columns_meta = [self._infer_column_role(df[c], str(c), n_rows) for c in df.columns]

        numerical_cols = [c["name"] for c in columns_meta if c["semantic_type"] == "numerical" and not c["is_identifier"]]
        categorical_cols = [c["name"] for c in columns_meta if c["semantic_type"] == "categorical" and not c["is_identifier"]]
        date_cols = [c["name"] for c in columns_meta if c["semantic_type"] == "datetime"]
        text_cols = [c["name"] for c in columns_meta if c["semantic_type"] == "text" and not c["is_identifier"]]
        identifier_cols = [c["name"] for c in columns_meta if c["is_identifier"]]

        # Potential target variables: numerical KPIs or low-cardinality categoricals
        target_candidates = []
        priority_targets = ["revenue", "sales", "profit", "score", "marks", "grade", "churn", "attrition", "amount", "price", "target", "label"]
        for c in numerical_cols + categorical_cols:
            if any(pt in c.lower() for pt in priority_targets):
                target_candidates.append(c)
        if not target_candidates and numerical_cols:
            target_candidates = numerical_cols[:2]

        detected_domain = self._detect_domain([str(c) for c in df.columns])

        overview = (
            f"Dataset contains {n_rows:,} records across {n_cols} columns in the '{detected_domain}' domain: "
            f"{len(numerical_cols)} numerical, {len(categorical_cols)} categorical, {len(date_cols)} date/time, "
            f"and {len(text_cols)} text fields."
        )

        # Optional LLM enrichment for executive dataset description
        if llm_service.is_available:
            prompt = (
                f"You are DataUnderstandingAgent. Summarize this dataset in 2 concise sentences.\n"
                f"Domain: {detected_domain}\nRows: {n_rows}, Columns: {n_cols}\n"
                f"Columns: {[c['name'] + ' (' + c['semantic_type'] + ')' for c in columns_meta[:20]]}\n"
                f"Potential targets: {target_candidates}"
            )
            llm_overview = llm_service.generate_text(prompt)
            if llm_overview:
                overview = llm_overview

        data = {
            "row_count": n_rows,
            "column_count": n_cols,
            "detected_domain": detected_domain,
            "columns": columns_meta,
            "numerical_columns": numerical_cols,
            "categorical_columns": categorical_cols,
            "date_columns": date_cols,
            "text_columns": text_cols,
            "identifier_columns": identifier_cols,
            "target_candidates": target_candidates[:5],
            "overview": overview,
        }

        reasoning = (
            f"Classified {n_cols} columns using dtype inspection, cardinality ratios, and datetime parsing. "
            f"Matched column vocabulary against domain taxonomy to identify '{detected_domain}'. "
            f"Selected {target_candidates[:3] or ['primary metrics']} as primary target candidates."
        )

        return AgentOutput(
            agent_name=self.agent_name,
            step_number=self.step_number,
            summary=overview,
            reasoning=reasoning,
            data=data,
        )
