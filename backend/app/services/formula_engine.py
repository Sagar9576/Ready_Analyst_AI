"""Safe, deterministic DAX-like metric expression engine (zero eval / zero arbitrary code execution)."""
import re
from typing import Any, Dict, List, Tuple
import pandas as pd

FUNC_PATTERN = re.compile(r"^(SUM|AVERAGE|AVG|COUNT|DISTINCTCOUNT|MIN|MAX)\(([^()]+)\)$", re.IGNORECASE)
DIVIDE_PATTERN = re.compile(r"^DIVIDE\((.+),\s*(.+)\)$", re.IGNORECASE)
COUNTROWS_PATTERN = re.compile(r"^COUNTROWS\(\s*\)$", re.IGNORECASE)


def _eval_atomic(expr: str, df: pd.DataFrame) -> float:
    e = expr.strip()
    if COUNTROWS_PATTERN.match(e):
        return float(len(df))

    # Numeric literal
    try:
        return float(e)
    except ValueError:
        pass

    m = FUNC_PATTERN.match(e)
    if not m:
        raise ValueError(
            f"Unsupported expression '{e}'. Use SUM(col), AVERAGE(col), COUNT(col), DISTINCTCOUNT(col), "
            f"MIN(col), MAX(col), COUNTROWS(), or DIVIDE(expr1, expr2)."
        )
    func = m.group(1).upper()
    col = m.group(2).strip().strip('"').strip("'")
    if col not in df.columns:
        raise ValueError(f"Column '{col}' does not exist in dataset. Available: {', '.join(df.columns[:12])}")

    if func == "COUNT":
        return float(df[col].notna().sum())
    if func == "DISTINCTCOUNT":
        return float(df[col].nunique(dropna=True))

    series = pd.to_numeric(df[col], errors="coerce").dropna()
    if len(series) == 0:
        return 0.0
    if func == "SUM":
        return float(series.sum())
    if func in ("AVERAGE", "AVG"):
        return float(series.mean())
    if func == "MIN":
        return float(series.min())
    if func == "MAX":
        return float(series.max())
    raise ValueError(f"Unsupported function '{func}'.")


def evaluate_metric_expression(expression: str, df: pd.DataFrame) -> float:
    """Safely evaluate a structured DAX-like expression against a DataFrame."""
    expr = expression.strip()
    if not expr:
        raise ValueError("Expression cannot be empty.")

    # DIVIDE(a, b)
    dm = DIVIDE_PATTERN.match(expr)
    if dm:
        num = evaluate_metric_expression(dm.group(1), df)
        den = evaluate_metric_expression(dm.group(2), df)
        return round(num / den, 6) if den != 0 else 0.0

    # Top-level binary + / - / * / / (outside parentheses)
    depth = 0
    for op in ("+", "-", "*", "/"):
        for idx in range(len(expr) - 1, -1, -1):
            ch = expr[idx]
            if ch == ")":
                depth += 1
            elif ch == "(":
                depth -= 1
            elif depth == 0 and ch == op and idx > 0:
                left = evaluate_metric_expression(expr[:idx], df)
                right = evaluate_metric_expression(expr[idx + 1 :], df)
                if op == "+":
                    return round(left + right, 6)
                if op == "-":
                    return round(left - right, 6)
                if op == "*":
                    return round(left * right, 6)
                if op == "/":
                    return round(left / right, 6) if right != 0 else 0.0

    return round(_eval_atomic(expr, df), 6)


def suggest_formula_from_nl(prompt: str, df: pd.DataFrame) -> Dict[str, Any]:
    """Translate a natural-language metric request into a validated DAX-like formula."""
    q = prompt.lower().strip()
    cols = [str(c) for c in df.columns]
    num_cols = [c for c in cols if pd.api.types.is_numeric_dtype(df[c])]

    def find_col(keywords: List[str]) -> str | None:
        for kw in keywords:
            for c in num_cols:
                if kw in c.lower():
                    return c
        return None

    rev = find_col(["revenue", "sales", "income", "amount"])
    prof = find_col(["profit", "net_income", "margin"])
    exp = find_col(["expense", "cost", "spend"])
    conv = find_col(["conversion"])
    clicks = find_col(["click", "lead"])

    if "margin" in q and prof and rev:
        expr = f"DIVIDE(SUM({prof}), SUM({rev}))"
        name, fmt = "Profit Margin", "percent"
    elif ("average order" in q or "aov" in q) and rev:
        expr = f"DIVIDE(SUM({rev}), COUNTROWS())"
        name, fmt = "Average Order Value", "currency"
    elif "conversion rate" in q and conv and clicks:
        expr = f"DIVIDE(SUM({conv}), SUM({clicks}))"
        name, fmt = "Conversion Rate", "percent"
    elif "net" in q and rev and exp:
        expr = f"SUM({rev}) - SUM({exp})"
        name, fmt = "Net Operating Income", "currency"
    elif "profit" in q and prof:
        expr = f"SUM({prof})"
        name, fmt = "Total Profit", "currency"
    elif any(k in q for k in ("revenue", "sales")) and rev:
        expr = f"SUM({rev})"
        name, fmt = "Total Revenue", "currency"
    elif "count" in q or "order" in q or "record" in q:
        expr = "COUNTROWS()"
        name, fmt = "Total Records", "number"
    elif num_cols:
        target = next((c for c in num_cols if c.lower() in q), num_cols[0])
        fn = "AVERAGE" if ("avg" in q or "average" in q or "mean" in q) else "SUM"
        expr = f"{fn}({target})"
        name, fmt = f"{fn.title()} of {target}", "number"
    else:
        expr = "COUNTROWS()"
        name, fmt = "Total Rows", "number"

    val = evaluate_metric_expression(expr, df)
    return {
        "name": name,
        "expression": expr,
        "format_type": fmt,
        "value": val,
        "description": f"Validated deterministic measure generated from request: '{prompt}'",
    }
