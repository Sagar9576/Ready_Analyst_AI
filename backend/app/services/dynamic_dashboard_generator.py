"""Requirement-driven, 7-Industry Dynamic Dashboard Generator (zero hardcoded dataset values)."""
from typing import Any, Dict, List, Optional
import pandas as pd

DOMAIN_THEMES: Dict[str, Dict[str, Any]] = {
    "HR Analytics": {
        "mode": "dark",
        "primary": "#8b5cf6",
        "secondary": "#1e1b4b",
        "accent": "#06b6d4",
        "softBg": "#1e1b4b",
        "palette": ["#8b5cf6", "#06b6d4", "#ec4899", "#10b981", "#f59e0b", "#6366f1"],
    },
    "Railway & Transportation": {
        "mode": "light",
        "primary": "#ea580c",
        "secondary": "#1e3a8a",
        "accent": "#0284c7",
        "softBg": "#fff7ed",
        "palette": ["#ea580c", "#1e3a8a", "#0284c7", "#f59e0b", "#10b981", "#6366f1"],
    },
    "E-Commerce Analytics": {
        "mode": "light",
        "primary": "#db2777",
        "secondary": "#831843",
        "accent": "#f43f5e",
        "softBg": "#fdf2f8",
        "palette": ["#db2777", "#f43f5e", "#a855f7", "#0ea5e9", "#f59e0b", "#10b981"],
    },
    "Healthcare Analytics": {
        "mode": "light",
        "primary": "#0d9488",
        "secondary": "#134e4a",
        "accent": "#0284c7",
        "softBg": "#f0fdfa",
        "palette": ["#0d9488", "#0284c7", "#6366f1", "#f59e0b", "#ef4444", "#10b981"],
    },
    "Sports & Cricket": {
        "mode": "dark",
        "primary": "#6366f1",
        "secondary": "#1e1b4b",
        "accent": "#f59e0b",
        "softBg": "#1e1b4b",
        "palette": ["#6366f1", "#f59e0b", "#ec4899", "#10b981", "#06b6d4", "#8b5cf6"],
    },
    "Entertainment & Media": {
        "mode": "dark",
        "primary": "#e11d48",
        "secondary": "#18181b",
        "accent": "#f59e0b",
        "softBg": "#27272a",
        "palette": ["#e11d48", "#f59e0b", "#06b6d4", "#8b5cf6", "#10b981", "#ec4899"],
    },
    "Sales Analytics": {
        "mode": "light",
        "primary": "#1d4ed8",
        "secondary": "#0f172a",
        "accent": "#0ea5e9",
        "softBg": "#eff6ff",
        "palette": ["#1d4ed8", "#0ea5e9", "#6366f1", "#10b981", "#f59e0b", "#ec4899"],
    },
}


def _match_cols_by_requirement(requirement: str, candidates: List[str]) -> List[str]:
    req = requirement.lower()
    matched = [c for c in candidates if any(tok in req for tok in c.lower().split("_") if len(tok) >= 3)]
    return matched


def generate_dynamic_dashboard(
    df: pd.DataFrame,
    understanding: Dict[str, Any],
    requirement: str = "",
    preferred_mode: Optional[str] = None,
) -> Dict[str, Any]:
    """Generate a tailored, requirement-driven dashboard configuration from real dataset columns."""
    domain = understanding.get("detected_domain", "Sales Analytics")
    num_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
    cat_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
    date_cols = [c for c in understanding.get("date_columns", []) if c in df.columns]

    theme = dict(DOMAIN_THEMES.get(domain, DOMAIN_THEMES["Sales Analytics"]))
    if preferred_mode in ("light", "dark"):
        theme["mode"] = preferred_mode

    req_low = requirement.lower().strip()
    req_nums = _match_cols_by_requirement(req_low, num_cols)
    req_cats = _match_cols_by_requirement(req_low, cat_cols)

    # Choose measures & dimensions prioritized by user requirement, then domain targets
    ordered_nums = req_nums + [c for c in num_cols if c not in req_nums]
    ordered_cats = req_cats + [c for c in cat_cols if c not in req_cats]

    m1 = ordered_nums[0] if ordered_nums else ""
    m2 = ordered_nums[1] if len(ordered_nums) > 1 else m1
    d1 = ordered_cats[0] if ordered_cats else (date_cols[0] if date_cols else "")
    d2 = ordered_cats[1] if len(ordered_cats) > 1 else d1

    visuals: List[Dict[str, Any]] = []

    # Requirement-driven layout adaptation:
    # A) Financial / Trend / Monthly focus -> Area trend + Comparison bar + Profit/Secondary bar + Summary table
    if any(w in req_low for w in ["trend", "monthly", "over time", "growth", "profit", "revenue", "financial", "forecast"]):
        dash_title = f"{domain} — Trend & Financial Performance"
        trend_dim = date_cols[0] if date_cols else d1
        if trend_dim and m1:
            visuals.append({
                "id": "gen_trend",
                "title": f"{m1} Trend Over {trend_dim}",
                "type": "area",
                "dimension": trend_dim,
                "measure": m1,
                "agg": "sum",
                "span": 2,
            })
        if d1 and m1:
            visuals.append({
                "id": "gen_bar1",
                "title": f"{m1} by {d1}",
                "type": "bar",
                "dimension": d1,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
        if d1 and m2:
            visuals.append({
                "id": "gen_bar2",
                "title": f"{m2} Comparison by {d1}",
                "type": "horizontal_bar",
                "dimension": d1,
                "measure": m2,
                "agg": "sum",
                "span": 1,
            })
    # B) Segment / Product / Region / Top Performer / Attrition / Venue focus -> Horizontal ranked + Donut + Radar + Table
    elif any(w in req_low for w in ["top", "best", "product", "region", "department", "attrition", "venue", "player", "route", "channel", "retention"]):
        dash_title = f"{domain} — Segment & Performance Breakdown"
        if d1 and m1:
            visuals.append({
                "id": "gen_hbar",
                "title": f"Top {d1} by {m1}",
                "type": "horizontal_bar",
                "dimension": d1,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
        if d2 and m1:
            visuals.append({
                "id": "gen_donut",
                "title": f"{m1} Share by {d2}",
                "type": "donut",
                "dimension": d2,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
        if d1 and m2:
            visuals.append({
                "id": "gen_radar",
                "title": f"Multi-Segment Profile ({d1})",
                "type": "radar",
                "dimension": d1,
                "measure": m2,
                "agg": "mean",
                "span": 1,
            })
        if d2 and m1:
            visuals.append({
                "id": "gen_table",
                "title": f"Detailed Performance Table ({d2})",
                "type": "table",
                "dimension": d2,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
    # C) Default Executive Domain Dashboard
    else:
        dash_title = f"{domain} — Executive Dashboard"
        if d1 and m1:
            visuals.append({
                "id": "gen_bar",
                "title": f"{m1} by {d1}",
                "type": "bar",
                "dimension": d1,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
        if d2 and m1:
            visuals.append({
                "id": "gen_donut",
                "title": f"Distribution by {d2}",
                "type": "donut",
                "dimension": d2,
                "measure": m1,
                "agg": "sum",
                "span": 1,
            })
        if (date_cols or d1) and m2:
            visuals.append({
                "id": "gen_area",
                "title": f"{m2} Trajectory",
                "type": "area",
                "dimension": date_cols[0] if date_cols else d1,
                "measure": m2,
                "agg": "mean",
                "span": 2,
            })

    return {
        "dashboard_name": dash_title,
        "detected_domain": domain,
        "requirement_used": requirement or "Auto-detected executive overview",
        "primary_metric": m1,
        "theme_config": theme,
        "visuals": visuals,
        "recommended_kpis": ordered_nums[:4],
    }
