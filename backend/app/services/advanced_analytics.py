"""Zero-cost Advanced Analytics Engine: Spearman+FDR, Chi-Square validity, Train/Test Regression, K-Means+Silhouette & Isolation Forest."""
from typing import Any, Dict, List
import numpy as np
import pandas as pd
from scipy import stats
from sklearn.cluster import KMeans
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LinearRegression
from sklearn.metrics import r2_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from app.services.file_processor import safe_to_python


def _benjamini_hochberg(p_values: List[float]) -> List[float]:
    """Benjamini-Hochberg FDR multiple-testing correction."""
    m = len(p_values)
    if m == 0:
        return []
    indexed = sorted(enumerate(p_values), key=lambda x: x[1])
    adjusted = [1.0] * m
    prev = 1.0
    for rank in range(m, 0, -1):
        orig_idx, pval = indexed[rank - 1]
        val = min(prev, (pval * m) / rank)
        adjusted[orig_idx] = round(min(1.0, val), 6)
        prev = val
    return adjusted


def run_advanced_analytics(df: pd.DataFrame, understanding: Dict[str, Any]) -> Dict[str, Any]:
    """Run deterministic advanced analytics with statistical validity checks and out-of-sample evaluation."""
    num_cols = [c for c in understanding.get("numerical_columns", []) if c in df.columns]
    cat_cols = [c for c in understanding.get("categorical_columns", []) if c in df.columns]
    target_candidates = understanding.get("target_candidates", [])
    primary_target = next((c for c in target_candidates if c in num_cols), num_cols[0] if num_cols else None)

    result: Dict[str, Any] = {
        "spearman_correlations": [],
        "chi_square_tests": [],
        "regression": {"available": False, "reason": "Requires at least 12 rows and 2 numerical columns."},
        "clustering": {"available": False, "reason": "Requires at least 10 rows and 2 numerical columns."},
        "anomalies": {"available": False, "count": 0, "records": []},
        "methodology_note": "All associations are statistical patterns and do not establish causal proof. Multiple-testing FDR adjustment applied.",
    }

    # 1. Spearman Rank Correlations + Benjamini-Hochberg FDR Correction
    spearman_list: List[Dict[str, Any]] = []
    for i in range(min(len(num_cols), 7)):
        for j in range(i + 1, min(len(num_cols), 7)):
            c1, c2 = num_cols[i], num_cols[j]
            pair = df[[c1, c2]].apply(pd.to_numeric, errors="coerce").dropna()
            if len(pair) >= 5 and pair[c1].nunique() > 1 and pair[c2].nunique() > 1:
                rho, pval = stats.spearmanr(pair[c1], pair[c2])
                if not np.isnan(rho) and not np.isnan(pval):
                    abs_r = abs(float(rho))
                    spearman_list.append({
                        "feature_a": c1,
                        "feature_b": c2,
                        "sample_size": int(len(pair)),
                        "spearman_rho": round(float(rho), 4),
                        "p_value": round(float(pval), 6),
                        "strength": "Strong" if abs_r >= 0.7 else ("Moderate" if abs_r >= 0.3 else "Weak"),
                        "significant": bool(pval < 0.05),
                    })
    if spearman_list:
        p_adj = _benjamini_hochberg([x["p_value"] for x in spearman_list])
        for item, padj in zip(spearman_list, p_adj):
            item["p_adjusted_fdr"] = padj
            item["significant_fdr"] = bool(padj < 0.05)
            item["practically_significant"] = bool(padj < 0.05 and abs(item["spearman_rho"]) >= 0.3)
    spearman_list.sort(key=lambda x: abs(x["spearman_rho"]), reverse=True)
    result["spearman_correlations"] = spearman_list[:6]

    # 2. Chi-Square Independence Tests WITH expected-frequency assumption check
    chi_list: List[Dict[str, Any]] = []
    for i in range(min(len(cat_cols), 4)):
        for j in range(i + 1, min(len(cat_cols), 4)):
            c1, c2 = cat_cols[i], cat_cols[j]
            ct = pd.crosstab(df[c1].astype(str), df[c2].astype(str))
            if ct.shape[0] >= 2 and ct.shape[1] >= 2 and ct.values.sum() >= 10:
                chi2, pval, dof, expected = stats.chi2_contingency(ct)
                min_exp = float(np.min(expected))
                pct_under_5 = float((expected < 5).mean() * 100)
                assumptions_met = bool(min_exp >= 1.0 and pct_under_5 <= 20.0)
                chi_list.append({
                    "dim_a": c1,
                    "dim_b": c2,
                    "sample_size": int(ct.values.sum()),
                    "chi2": round(float(chi2), 3),
                    "p_value": round(float(pval), 6),
                    "dof": int(dof),
                    "min_expected_freq": round(min_exp, 2),
                    "assumptions_met": assumptions_met,
                    "significant": bool(pval < 0.05 and assumptions_met),
                    "summary": (
                        f"Significant association between {c1} and {c2} (p={pval:.4f}, n={int(ct.values.sum())})."
                        if (pval < 0.05 and assumptions_met)
                        else (
                            f"Chi-square assumptions violated (min expected={min_exp:.2f}, {pct_under_5:.0f}% cells < 5); interpret cautiously."
                            if not assumptions_met
                            else f"No statistically significant association between {c1} and {c2} (p={pval:.4f})."
                        )
                    ),
                })
    result["chi_square_tests"] = chi_list[:4]

    # 3. Linear Regression with 80/20 Train/Test Out-of-Sample Evaluation
    if primary_target and len(num_cols) >= 2 and len(df) >= 12:
        predictors = [c for c in num_cols if c != primary_target][:6]
        reg_df = df[predictors + [primary_target]].apply(pd.to_numeric, errors="coerce").dropna()
        if len(reg_df) >= 12:
            X = reg_df[predictors].values
            y = reg_df[primary_target].values
            X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
            scaler = StandardScaler()
            X_train_s = scaler.fit_transform(X_train)
            X_test_s = scaler.transform(X_test)
            model = LinearRegression()
            model.fit(X_train_s, y_train)
            train_preds = model.predict(X_train_s)
            test_preds = model.predict(X_test_s)
            train_r2 = float(r2_score(y_train, train_preds))
            test_r2 = float(r2_score(y_test, test_preds)) if len(y_test) >= 2 else train_r2
            test_rmse = float(np.sqrt(np.mean((y_test - test_preds) ** 2)))
            drivers = [
                {"feature": col, "standardized_coef": round(float(coef), 4)}
                for col, coef in zip(predictors, model.coef_)
            ]
            drivers.sort(key=lambda x: abs(x["standardized_coef"]), reverse=True)
            result["regression"] = {
                "available": True,
                "target": primary_target,
                "r2_score": round(train_r2, 4),
                "train_r2": round(train_r2, 4),
                "test_r2": round(test_r2, 4),
                "rmse": round(test_rmse, 4),
                "test_rmse": round(test_rmse, 4),
                "sample_size": len(reg_df),
                "train_size": len(y_train),
                "test_size": len(y_test),
                "drivers": drivers,
            }

    # 4. K-Means Clustering with Silhouette Quality Score
    if len(num_cols) >= 2 and len(df) >= 10:
        cl_cols = num_cols[:5]
        cl_df = df[cl_cols].apply(pd.to_numeric, errors="coerce").dropna()
        if len(cl_df) >= 9:
            k = min(3, max(2, len(cl_df) // 4))
            scaled = StandardScaler().fit_transform(cl_df.values)
            km = KMeans(n_clusters=k, n_init=10, random_state=42)
            labels = km.fit_predict(scaled)
            sil = round(float(silhouette_score(scaled, labels)), 4) if len(set(labels)) > 1 else 0.0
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
                "silhouette_score": sil,
                "quality_label": "Strong" if sil >= 0.5 else ("Moderate" if sil >= 0.25 else "Weak separation"),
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
                "contamination": 0.08,
                "count": int((flags == -1).sum()),
                "percent": round((int((flags == -1).sum()) / len(an_df)) * 100, 1),
                "records": records,
            }

    return result
