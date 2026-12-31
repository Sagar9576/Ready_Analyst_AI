"""Requirement-driven, 7-Industry Dynamic Dashboard Generator (zero hardcoded dataset values).

Content (KPIs, charts, dimensions, measures, titles, layout) is generated dynamically per dataset
and user prompt, while brand colours always inherit the official Ready Analyst AI design system.
"""
from typing import Any, Dict, List, Optional
import pandas as pd

OFFICIAL_BRAND_THEME: Dict[str, Any] = {
    "mode": "light",
    "primary": "#174B3A",
    "secondary": "#25352D",
    "accent": "#2E8060",
    "softBg": "#E3EAE3",
    "palette": ["#174B3A", "#2E8060", "#4D8B72", "#D8A76A", "#AFC5CE", "#D9C9E8"],
}

DOMAIN_THEMES: Dict[str, Dict[str, Any]] = {
    "HR Analytics": dict(OFFICIAL_BRAND_THEME),
    "Railway & Transportation": dict(OFFICIAL_BRAND_THEME),
    "E-Commerce Analytics": dict(OFFICIAL_BRAND_THEME),
    "Healthcare Analytics": dict(OFFICIAL_BRAND_THEME),
    "Sports & Cricket": dict(OFFICIAL_BRAND_THEME),
    "Entertainment & Media": dict(OFFICIAL_BRAND_THEME),
    "Sales Analytics": dict(OFFICIAL_BRAND_THEME),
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
    # C) Default Executive Domain Dashboard — generate all meaningful charts supported by real columns
    else:
        dash_title = f"{domain} — Executive Dashboard"
        if d1 and m1:
            visuals.append({
                "id": "gen_bar",
                "title": f"Total {m1} by {d1}",
                "type": "bar",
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
        if (date_cols or d1) and m1:
            trend_dim = date_cols[0] if date_cols else d1
            visuals.append({
                "id": "gen_area",
                "title": f"{m1} Trend by {trend_dim}",
                "type": "area",
                "dimension": trend_dim,
                "measure": m1,
                "agg": "sum" if date_cols else "mean",
                "span": 2,
            })
        if d1 and m2 and m2 != m1:
            visuals.append({
                "id": "gen_hbar_m2",
                "title": f"{m2} Comparison by {d1}",
                "type": "horizontal_bar",
                "dimension": d1,
                "measure": m2,
                "agg": "sum",
                "span": 1,
            })
        if d2 and m2:
            visuals.append({
                "id": "gen_radar",
                "title": f"Average {m2} Profile ({d2})",
                "type": "radar",
                "dimension": d2,
                "measure": m2,
                "agg": "mean",
                "span": 1,
            })
        if d1 and m1:
            visuals.append({
                "id": "gen_table",
                "title": f"Detailed {m1} Summary by {d1}",
                "type": "table",
                "dimension": d1,
                "measure": m1,
                "agg": "sum",
                "span": 2 if len(visuals) % 2 == 0 else 1,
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
