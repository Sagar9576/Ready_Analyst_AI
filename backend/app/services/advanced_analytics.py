"""Zero-cost Advanced Analytics Engine: Spearman, Chi-Square, Regression, K-Means Clustering & Anomaly Detection."""
from typing import Any, Dict, List
import numpy as np
import pandas as pd
from scipy import stats
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LinearRegression
from sklearn.metrics import r2_score
from sklearn.preprocessing import StandardScaler
from app.services.file_processor import safe_to_python


def run_advanced_analytics(df: pd.DataFrame, understanding: Dict[str, Any]) -> Dict[str, Any]:
    """Run deterministic advanced analytics strictly validated against dataset size and schema."""
    num_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
    cat_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
    target_candidates = understanding.get("target_candidates", [])
    primary_target = next((c for c in target_candidates if c in num_cols), num_cols[0] if num_cols else None)

    result: Dict[str, Any] = {
        "spearman_correlations": [],
        "chi_square_tests": [],
        "regression": {"available": False, "reason": "Requires at least 10 rows and 2 numerical columns."},
        "clustering": {"available": False, "reason": "Requires at least 10 rows and 2 numerical columns."},
        "anomalies": {"available": False, "count": 0, "records": []},
        "methodology_note": "All associations are statistical patterns and do not establish causal proof.",
    }

    # 1. Spearman Rank Correlations
    spearman_list: List[Dict[str, Any]] = []
    for i in range(min(len(num_cols), 7)):
        for j in range(i + 1, min(len(num_cols), 7)):
            c1, c2 = num_cols[i], num_cols[j]
            pair = df[[c1, c2]].apply(pd.to_numeric, errors="coerce").dropna()
            if len(pair) >= 5 and pair[c1].nunique() > 1 and pair[c2].nunique() > 1:
                rho, pval = stats.spearmanr(pair[c1], pair[c2])
                if not np.isnan(rho) and not np.isnan(pval):
                    spearman_list.append({
                        "feature_a": c1,
                        "feature_b": c2,
                        "spearman_rho": round(float(rho), 4),
                        "p_value": round(float(pval), 6),
                        "significant": bool(pval < 0.05),
                    })
    spearman_list.sort(key=lambda x: abs(x["spearman_rho"]), reverse=True)
    result["spearman_correlations"] = spearman_list[:6]

    # 2. Chi-Square Independence Tests between categorical dimensions
    chi_list: List[Dict[str, Any]] = []
    for i in range(min(len(cat_cols), 4)):
        for j in range(i + 1, min(len(cat_cols), 4)):
            c1, c2 = cat_cols[i], cat_cols[j]
            ct = pd.crosstab(df[c1].astype(str), df[c2].astype(str))
            if ct.shape[0] >= 2 and ct.shape[1] >= 2 and ct.values.sum() >= 10:
                chi2, pval, dof, _ = stats.chi2_contingency(ct)
                chi_list.append({
                    "dim_a": c1,
                    "dim_b": c2,
                    "chi2": round(float(chi2), 3),
                    "p_value": round(float(pval), 6),
                    "dof": int(dof),
                    "significant": bool(pval < 0.05),
                    "summary": (
                        f"Significant association between {c1} and {c2} (p={pval:.4f})."
                        if pval < 0.05
                        else f"No statistically significant association between {c1} and {c2} (p={pval:.4f})."
                    ),
                })
    result["chi_square_tests"] = chi_list[:4]

    # 3. Linear Regression (Feature Drivers of Primary Target)
    if primary_target and len(num_cols) >= 2 and len(df) >= 10:
        predictors = [c for c in num_cols if c != primary_target][:6]
        reg_df = df[predictors + [primary_target]].apply(pd.to_numeric, errors="coerce").dropna()
        if len(reg_df) >= 10:
            X = reg_df[predictors].values
            y = reg_df[primary_target].values
            scaler = StandardScaler()
            X_scaled = scaler.fit_transform(X)
            model = LinearRegression()
            model.fit(X_scaled, y)
            preds = model.predict(X_scaled)
            r2 = float(r2_score(y, preds))
            rmse = float(np.sqrt(np.mean((y - preds) ** 2)))
            drivers = [
                {"feature": col, "standardized_coef": round(float(coef), 4)}
                for col, coef in zip(predictors, model.coef_)
            ]
            drivers.sort(key=lambda x: abs(x["standardized_coef"]), reverse=True)
            result["regression"] = {
                "available": True,
                "target": primary_target,
                "r2_score": round(r2, 4),
                "rmse": round(rmse, 4),
                "sample_size": len(reg_df),
                "drivers": drivers,
            }

    # 4. K-Means Clustering (Entity / Customer Segmentation)
    if len(num_cols) >= 2 and len(df) >= 10:
        cl_cols = num_cols[:5]
        cl_df = df[cl_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(cl_df) >= 9:
            k = min(3, max(2, len(cl_df) // 4))
            scaled = StandardScaler().fit_transform(cl_df.values)
            km = KMeans(n_clusters=k, n_init=10, random_state=42)
            labels = km.fit_predict(scaled)
            cl_df = cl_df.copy()
            cl_df["_cluster"] = labels
            segments = []
            for cid in sorted(cl_df["_cluster"].unique()):
                sub = cl_df[cl_df["_cluster"] == cid]
                segments.append({
                    "segment": f"Segment {int(cid) + 1}",
                    "count": int(len(sub)),
                    "percent": round((len(sub) / len(cl_df)) * 100, 1),
                    "means": {c: safe_to_python(sub[c].mean()) for c in cl_cols[:3]},
                })
            result["clustering"] = {
                "available": True,
                "features_used": cl_cols,
                "k": int(k),
                "segments": segments,
            }

    # 5. Isolation Forest Anomaly Detection
    if len(num_cols) >= 1 and len(df) >= 10:
        an_cols = num_cols[:5]
        an_df = df[an_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(an_df) >= 10:
            iso = IsolationForest(contamination=0.08, random_state=42)
            flags = iso.fit_predict(an_df.values)
            scores = iso.decision_function(an_df.values)
            anom_idx = an_df.index[flags == -1].tolist()[:10]
            records = []
            for idx in anom_idx:
                row_preview = {str(c): safe_to_python(df.loc[idx, c]) for c in list(df.columns)[:6]}
                pos = an_df.index.get_loc(idx)
                row_preview["_anomaly_score"] = round(float(scores[pos]), 4)
                records.append(row_preview)
            result["anomalies"] = {
                "available": True,
                "count": int((flags == -1).sum()),
                "percent": round((int((flags == -1).sum()) / len(an_df)) * 100, 1),
                "records": records,
            }

    return result
