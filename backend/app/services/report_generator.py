from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Tuple
from xml.sax.saxutils import escape as xml_escape
import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from app.config import get_settings
from app.models import AnalysisRun, Dataset
from app.security import neutralize_formula_cell
from app.services.dataset_metrics import normalize_missing_and_whitespace
from app.services.file_processor import load_dataset


def _safe_p(text: Any) -> str:
    """Escape untrusted XML/HTML characters before inserting into ReportLab Paragraph."""
    return xml_escape(str(text if text is not None else ""))


def validate_report_consistency(analysis: AnalysisRun, dataset: Dataset) -> Dict[str, Any]:
    """Independently verify report KPIs, record reconciliation, and quality score before exporting PDF."""
    cleaning = analysis.cleaning_output or {}
    understanding = analysis.understanding_output or {}
    checks = []

    rows_before = int(cleaning.get("rows_before", understanding.get("row_count", dataset.row_count or 0)))
    rows_after = int(cleaning.get("rows_after", rows_before))
    dup_count = int(cleaning.get("duplicate_count", 0))
    inv_removed = int(cleaning.get("invalid_records_removed", 0))

    reconciled = (rows_before - dup_count - inv_removed) == rows_after
    checks.append({
        "check": "Record Reconciliation (raw - duplicates - invalid == cleaned)",
        "passed": reconciled,
        "detail": f"{rows_before:,} - {dup_count:,} - {inv_removed:,} = {rows_before - dup_count - inv_removed:,} (cleaned: {rows_after:,})",
    })

    # Recompute quality score independently from formula
    missing_pct = float(cleaning.get("missing_percent", 0.0))
    dup_pct = float(cleaning.get("duplicate_percent", round((dup_count / max(rows_before, 1)) * 100, 2)))
    outlier_pct = float(cleaning.get("outlier_percent", 0.0))
    recalc_score = max(0.0, min(100.0, round(100.0 - (missing_pct * 1.8) - (dup_pct * 1.5) - (outlier_pct * 0.8), 1)))
    stored_score = float(cleaning.get("data_quality_score", analysis.data_quality_score or 0.0))
    score_ok = abs(recalc_score - stored_score) <= 1.0
    checks.append({
        "check": "Data Quality Score Reproducibility",
        "passed": score_ok,
        "detail": f"Stored {stored_score}/100 vs Formula {recalc_score}/100",
    })

    # Independently recompute metrics directly from saved raw & cleaned files on disk
    disk_raw_ok = True
    disk_clean_ok = True
    if dataset.original_path and Path(dataset.original_path).exists():
        raw_df = load_dataset(dataset.original_path, dataset.file_type)
        norm_df, norm_info = normalize_missing_and_whitespace(raw_df)
        actual_raw_rows = int(len(raw_df))
        actual_missing_detected = norm_info["total_missing_detected"]
        actual_dups_detected = int(norm_df.duplicated(keep="first").sum())
        disk_raw_ok = actual_raw_rows == rows_before and actual_dups_detected == dup_count
        checks.append({
            "check": "Independent Raw File Verification",
            "passed": disk_raw_ok,
            "detail": (
                f"Disk original rows={actual_raw_rows:,} (reported {rows_before:,}), "
                f"detected missing cells={actual_missing_detected:,}, "
                f"consistent duplicates={actual_dups_detected:,} (reported {dup_count:,})"
            ),
        })

    if dataset.cleaned_path and Path(dataset.cleaned_path).exists():
        clean_df = load_dataset(dataset.cleaned_path, "csv")
        actual_cleaned_rows = int(len(clean_df))
        actual_cleaned_missing = int(clean_df.isna().sum().sum())
        disk_clean_ok = actual_cleaned_rows == rows_after
        checks.append({
            "check": "Independent Cleaned File Verification",
            "passed": disk_clean_ok,
            "detail": (
                f"Disk cleaned rows={actual_cleaned_rows:,} (reported {rows_after:,}), "
                f"remaining nulls={actual_cleaned_missing:,}"
            ),
        })

    warnings = [f"{c['check']}: {c['detail']}" for c in checks if not c["passed"]]
    all_passed = len(warnings) == 0
    if not reconciled:
        raise ValueError(f"Report export blocked: record reconciliation mismatch ({checks[0]['detail']}).")
    if not disk_raw_ok or not disk_clean_ok:
        raise ValueError(f"Report export blocked: saved file row count mismatch ({'; '.join(warnings)}).")

    return {
        "status": "VERIFIED (PASS)" if all_passed else f"WARNING ({len(warnings)} issue(s))",
        "all_passed": all_passed,
        "warnings": warnings,
        "recalculated_quality_score": recalc_score,
        "missing_deduction": round(missing_pct * 1.8, 2),
        "duplicate_deduction": round(dup_pct * 1.5, 2),
        "outlier_deduction": round(outlier_pct * 0.8, 2),
        "checks": checks,
    }


def _page_footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#64748b"))
    canvas.drawString(42, 24, "Ready Analyst AI — Enterprise Executive Analytics Report (Verified & Data-Grounded)")
    canvas.drawRightString(letter[0] - 42, 24, f"Page {doc.page}")
    canvas.restoreState()


def _styled_table(data, col_widths, header_bg="#1e293b"):
    tbl = Table(data, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_bg)),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.2),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    return tbl


def _build_bar_drawing(title: str, labels: list, values: list) -> Drawing:
    d = Drawing(480, 185)
    d.add(String(10, 170, title, fontName="Helvetica-Bold", fontSize=9.5, fillColor=colors.HexColor("#0f172a")))
    bc = VerticalBarChart()
    bc.x = 48
    bc.y = 32
    bc.height = 122
    bc.width = 410
    bc.data = [values]
    bc.bars[0].fillColor = colors.HexColor("#2563eb")
    bc.categoryAxis.categoryNames = [str(lbl)[:14] for lbl in labels]
    bc.categoryAxis.labels.fontSize = 7.5
    bc.valueAxis.labels.fontSize = 7.5
    bc.valueAxis.valueMin = 0
    d.add(bc)
    return d


def generate_pdf_report(analysis: AnalysisRun, dataset: Dataset) -> str:
    """Generate a validated, 10-section enterprise Executive Analytics PDF report."""
    validation = validate_report_consistency(analysis, dataset)

    settings = get_settings()
    output_path = settings.storage_path / "reports" / f"Ready_Analyst_Report_{analysis.id[:8]}.pdf"
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=letter,
        rightMargin=42,
        leftMargin=42,
        topMargin=42,
        bottomMargin=42,
        title=f"Ready Analyst AI Report — {dataset.name}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleCustom", parent=styles["Title"], textColor=colors.HexColor("#0f172a"), fontSize=20, spaceAfter=6)
    h1_style = ParagraphStyle("H1Custom", parent=styles["Heading2"], textColor=colors.HexColor("#1d4ed8"), fontSize=12.5, spaceBefore=14, spaceAfter=6)
    body_style = ParagraphStyle("BodyCustom", parent=styles["BodyText"], fontSize=9, leading=13, textColor=colors.HexColor("#1e293b"), spaceAfter=5)
    cell_style = ParagraphStyle("CellCustom", parent=styles["BodyText"], fontSize=8, leading=10.5, textColor=colors.HexColor("#1e293b"))

    understanding = analysis.understanding_output or {}
    cleaning = analysis.cleaning_output or {}
    eda = analysis.eda_output or {}
    statistical = analysis.statistical_output or {}
    visualization = analysis.visualization_output or {}
    insights = analysis.insights_output or {}

    story = []

    # Title Header
    story.append(Paragraph("Ready Analyst AI — Executive Analytics Report", title_style))
    story.append(Paragraph(
        f"<b>Dataset:</b> {_safe_p(dataset.name)} ({_safe_p(dataset.original_filename)}) &nbsp;|&nbsp; "
        f"<b>Domain:</b> {_safe_p(analysis.detected_domain)} &nbsp;|&nbsp; "
        f"<b>Generated:</b> {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}<br/>"
        f"<b>Report Validation Status:</b> <font color='#047857'><b>{_safe_p(validation['status'])}</b></font> &nbsp;|&nbsp; "
        f"<b>Data Quality Score:</b> {analysis.data_quality_score}/100",
        body_style,
    ))
    story.append(Spacer(1, 8))

    # 1. Executive Summary
    story.append(Paragraph("1. Executive Summary", h1_style))
    story.append(Paragraph(_safe_p(insights.get("executive_summary", "Autonomous analysis completed.")), body_style))

    # 2. Dataset Profile
    story.append(Paragraph("2. Dataset Profile", h1_style))
    profile_rows = [
        ["Attribute", "Value"],
        ["Original File", dataset.original_filename],
        ["Detected Business Domain", analysis.detected_domain],
        ["Total Columns", str(understanding.get("column_count", dataset.column_count))],
        ["Numerical / Categorical / Date Columns", f"{len(understanding.get('numerical_columns', []))} / {len(understanding.get('categorical_columns', []))} / {len(understanding.get('date_columns', []))}"],
        ["Primary Target Candidates", ", ".join(understanding.get("target_candidates", [])[:5]) or "None detected"],
    ]
    story.append(_styled_table(profile_rows, [2.4 * inch, 4.9 * inch]))

    # 3. Data Reconciliation & Quality Assessment
    story.append(Paragraph("3. Data Reconciliation &amp; Quality Assessment", h1_style))
    rec_rows = [
        ["Reconciliation Item", "Count", "Explanation"],
        ["Original Raw Records", f"{cleaning.get('rows_before', 0):,}", "Immutable raw uploaded dataset"],
        ["Exact Raw Duplicates Removed", f"{cleaning.get('exact_duplicates_raw', 0):,}", "Identical rows present before normalization"],
        ["Normalization Duplicates Removed", f"{cleaning.get('normalized_duplicates_additional', 0):,}", "Rows identical after whitespace/null-token cleanup"],
        ["Total Duplicates Removed", f"{cleaning.get('duplicate_count', 0):,}", "Sum of exact + normalization duplicates"],
        ["Invalid Records Deleted", f"{cleaning.get('invalid_records_removed', 0):,}", "Non-destructive policy: invalid formats standardized"],
        ["Records Retained After Outlier Flagging", f"{cleaning.get('records_retained_after_outliers', cleaning.get('rows_after', 0)):,}", "IQR outliers flagged only; 0 rows deleted"],
        ["Final Cleaned Records", f"{cleaning.get('rows_after', 0):,}", "Reconciled: Raw - Duplicates - Invalid = Cleaned"],
    ]
    story.append(_styled_table(rec_rows, [2.4 * inch, 1.0 * inch, 3.9 * inch]))
    story.append(Spacer(1, 6))

    # Quality Score Formula & Weighted Breakdown
    q_rows = [
        ["Quality Dimension", "Observed %", "Weight", "Deduction"],
        ["Missing Values (Before Imputation)", f"{cleaning.get('missing_percent', 0)}%", "× 1.8", f"-{validation['missing_deduction']}"],
        ["Duplicate Records", f"{cleaning.get('duplicate_percent', 0)}%", "× 1.5", f"-{validation['duplicate_deduction']}"],
        ["Statistical Outliers (IQR Flagged)", f"{cleaning.get('outlier_percent', 0)}%", "× 0.8", f"-{validation['outlier_deduction']}"],
        ["Reproducible Quality Score", "Base 100.0", "Clamped [0, 100]", f"{cleaning.get('data_quality_score', analysis.data_quality_score)}/100"],
    ]
    story.append(_styled_table(q_rows, [2.6 * inch, 1.3 * inch, 1.5 * inch, 1.9 * inch]))
    story.append(
        Paragraph(
            "<i>Methodology Note: Data Quality Score measures structural completeness (missingness), uniqueness (duplicates), "
            "and statistical outlier spread. It is distinct from factual Data Accuracy, which requires verification against external ground-truth systems.</i>",
            body_style,
        )
    )
    story.append(Spacer(1, 6))

    # Cleaning Audit Trail
    audit_log = cleaning.get("audit_log", [])
    if audit_log:
        audit_rows = [["Cleaning Operation", "Affected", "Removed", "Audit Detail"]]
        for a in audit_log:
            audit_rows.append([
                Paragraph(str(a.get("operation", "")), cell_style),
                str(a.get("affected_records", 0)),
                str(a.get("records_removed", 0)),
                Paragraph(str(a.get("notes", "")), cell_style),
            ])
        story.append(_styled_table(audit_rows, [1.8 * inch, 0.8 * inch, 0.7 * inch, 4.0 * inch]))

    # 4. Key Business Findings & Trend Analysis
    story.append(PageBreak())
    story.append(Paragraph("4. Key Business Findings &amp; Trend Analysis", h1_style))
    trend = eda.get("time_trends") or {}
    if trend.get("points"):
        pts = trend["points"]
        t_rows = [
            ["Trend Metric", "Value"],
            ["Analyzed Metric & Date Column", f"{trend.get('metric')} by {trend.get('date_column')}"],
            ["Starting Period & Value", f"{pts[0]['period']} — {pts[0]['total']:,.2f}"],
            ["Ending Period & Value", f"{pts[-1]['period']} — {pts[-1]['total']:,.2f}"],
            ["Overall Growth Rate", f"{trend.get('overall_change_pct', 0):+.1f}% ({trend.get('direction', 'stable')})"],
            ["Growth Formula", trend.get("growth_formula", "((last - first) / abs(first)) * 100")],
            ["Valid Periods / Excluded Dates", f"{len(pts)} valid periods ({trend.get('valid_records', 0):,} valid rows; {trend.get('invalid_or_missing_dates', 0):,} invalid/missing dates)"],
        ]
        story.append(_styled_table(t_rows, [2.4 * inch, 4.9 * inch]))
        story.append(Spacer(1, 6))

    for item in insights.get("key_findings", []):
        story.append(Paragraph(f"• <b>{_safe_p(item.get('title', ''))}</b>: {_safe_p(item.get('detail', ''))}", body_style))

    # 5. Visualizations
    story.append(Paragraph("5. Visualizations &amp; Chart Audit", h1_style))
    charts = visualization.get("charts", [])
    bar_chart = next((c for c in charts if c.get("type") == "bar" and c.get("data")), None)
    if bar_chart:
        top_bars = bar_chart["data"][:7]
        labels = [str(r.get(bar_chart.get("x_key", "category"), "")) for r in top_bars]
        vals = [float(r.get(bar_chart.get("y_keys", ["total"])[0], 0) or 0) for r in top_bars]
        if any(v > 0 for v in vals):
            story.append(_build_bar_drawing(bar_chart.get("title", "Top Segments"), labels, vals))
            story.append(Spacer(1, 6))

    if charts:
        ch_rows = [["Chart Title", "Type", "Records Used", "Selection Rationale"]]
        for ch in charts:
            ch_rows.append([
                Paragraph(str(ch.get("title", "")), cell_style),
                str(ch.get("type", "")),
                f"{ch.get('records_used', cleaning.get('rows_after', 0)):,}",
                Paragraph(str(ch.get("selection_reason", ch.get("subtitle", ""))), cell_style),
            ])
        story.append(_styled_table(ch_rows, [2.0 * inch, 0.8 * inch, 0.9 * inch, 3.6 * inch]))

    # 6. Statistical Analysis (ALL computed correlations with r, p, n, strength, practical significance)
    story.append(Paragraph("6. Statistical Analysis", h1_style))
    corrs = statistical.get("significant_correlations", [])
    if corrs:
        c_rows = [["Feature Pair", "Pearson r", "p-value", "n", "Strength", "Practical Meaning"]]
        for c in corrs:
            c_rows.append([
                Paragraph(f"{c['feature_a']} vs {c['feature_b']}", cell_style),
                str(c["pearson_r"]),
                str(c["p_value"]),
                str(c.get("sample_size", "—")),
                str(c.get("strength", "—")),
                "Actionable" if c.get("is_practically_significant") else ("Weak (Stat-only)" if c.get("is_significant") else "Not Significant"),
            ])
        story.append(_styled_table(c_rows, [2.2 * inch, 0.8 * inch, 0.8 * inch, 0.6 * inch, 0.9 * inch, 2.0 * inch]))
        story.append(Spacer(1, 6))

    hyps = statistical.get("hypothesis_tests", [])
    if hyps:
        h_rows = [["Test", "Factor → Target", "p-value", "n", "Conclusion"]]
        for h in hyps:
            h_rows.append([
                h.get("test", ""),
                f"{h.get('factor')} → {h.get('target')}",
                str(h.get("p_value")),
                str(h.get("sample_size", "—")),
                Paragraph(str(h.get("conclusion", "")), cell_style),
            ])
        story.append(_styled_table(h_rows, [1.1 * inch, 1.5 * inch, 0.7 * inch, 0.6 * inch, 3.4 * inch]))

    # 7. Outlier & Anomaly Analysis
    story.append(Paragraph("7. Outlier &amp; Anomaly Analysis", h1_style))
    outliers = cleaning.get("outliers_detected", {})
    if outliers:
        o_rows = [["Column", "IQR Outliers Flagged", "Type", "Treatment Applied"]]
        for col, cnt in list(outliers.items())[:12]:
            o_rows.append([col, f"{cnt:,}", "Statistical IQR Outlier (not invalid)", "Flagged non-destructively; row retained"])
        story.append(_styled_table(o_rows, [2.1 * inch, 1.2 * inch, 1.8 * inch, 2.2 * inch]))
    else:
        story.append(Paragraph("No statistical IQR outliers were detected in numerical columns.", body_style))

    # 8. Structured Business Recommendations
    story.append(Paragraph("8. Business Recommendations", h1_style))
    recs = insights.get("recommendations", [])
    if recs:
        r_rows = [["Priority", "Recommendation", "Action & Evidence", "Expected Impact"]]
        for rec in recs:
            r_rows.append([
                rec.get("priority", "Medium"),
                Paragraph(str(rec.get("title", "")), cell_style),
                Paragraph(str(rec.get("action", "")), cell_style),
                Paragraph(str(rec.get("impact", "Measurable KPI improvement")), cell_style),
            ])
        story.append(_styled_table(r_rows, [0.75 * inch, 1.65 * inch, 3.2 * inch, 1.7 * inch]))

    # 9. Methodology & Statistical Limitations
    story.append(Paragraph("9. Methodology &amp; Statistical Limitations", h1_style))
    for lim in statistical.get("limitations", insights.get("statistical_limitations", [])):
        story.append(Paragraph(f"• {lim}", body_style))
    story.append(Paragraph(f"• Pre-export validation checks: {'; '.join(c['check'] + ' [' + ('PASS' if c['passed'] else 'FAIL') + ']' for c in validation['checks'])}.", body_style))

    # 10. Appendix: Detailed Descriptive Metrics
    desc = eda.get("descriptive_stats", {})
    if desc:
        story.append(PageBreak())
        story.append(Paragraph("10. Appendix — Detailed Numerical Metrics", h1_style))
        a_rows = [["Column", "Count", "Mean", "Median", "Std Dev", "Min", "Max"]]
        for col, st in list(desc.items())[:15]:
            a_rows.append([
                col,
                str(st.get("count", "")),
                str(st.get("mean", "")),
                str(st.get("median", "")),
                str(st.get("std", "")),
                str(st.get("min", "")),
                str(st.get("max", "")),
            ])
        story.append(_styled_table(a_rows, [1.8 * inch, 0.7 * inch, 1.0 * inch, 1.0 * inch, 0.9 * inch, 0.95 * inch, 0.95 * inch]))

    doc.build(story, onFirstPage=_page_footer, onLaterPages=_page_footer)
    return str(output_path)


def generate_excel_report(analysis: AnalysisRun, dataset: Dataset) -> str:
    validation = validate_report_consistency(analysis, dataset)
    settings = get_settings()
    output_path = settings.storage_path / "reports" / f"Ready_Analyst_Report_{analysis.id[:8]}.xlsx"
    wb = Workbook()

    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    # Sheet 1: Executive Summary & Reconciliation
    ws1 = wb.active
    ws1.title = "Executive Summary"
    insights = analysis.insights_output or {}
    understanding = analysis.understanding_output or {}
    cleaning = analysis.cleaning_output or {}

    rows = [
        ["Ready Analyst AI Report", dataset.name],
        ["Report Validation Status", validation["status"]],
        ["Detected Domain", analysis.detected_domain],
        ["Data Quality Score", f"{analysis.data_quality_score}/100"],
        ["Original Rows", cleaning.get("rows_before", understanding.get("row_count", 0))],
        ["Exact Raw Duplicates Removed", cleaning.get("exact_duplicates_raw", 0)],
        ["Normalization Duplicates Removed", cleaning.get("normalized_duplicates_additional", 0)],
        ["Total Duplicates Removed", cleaning.get("duplicate_count", 0)],
        ["Invalid Records Deleted", cleaning.get("invalid_records_removed", 0)],
        ["Cleaned Rows", cleaning.get("rows_after", 0)],
        ["Total Columns", understanding.get("column_count", 0)],
        ["Missing Values (Before)", cleaning.get("total_missing_before", 0)],
        ["Missing Values (After)", cleaning.get("total_missing_after", 0)],
        ["Executive Summary", insights.get("executive_summary", "")],
    ]
    for r in rows:
        ws1.append(r)

    # Sheet 2: Descriptive Statistics
    ws2 = wb.create_sheet("Descriptive Statistics")
    headers = ["Column", "Count", "Mean", "Median", "Std Dev", "Min", "Q25", "Q75", "Max", "Skewness"]
    ws2.append(headers)
    for cell in ws2[1]:
        cell.fill = header_fill
        cell.font = header_font

    desc = (analysis.eda_output or {}).get("descriptive_stats", {})
    for col, st in desc.items():
        ws2.append([
            col, st.get("count"), st.get("mean"), st.get("median"),
            st.get("std"), st.get("min"), st.get("q25"), st.get("q75"),
            st.get("max"), st.get("skewness"),
        ])

    # Sheet 3: Statistical Correlations & Recommendations
    ws3 = wb.create_sheet("Insights & Statistics")
    ws3.append(["Category", "Item", "Detail / Metrics"])
    for cell in ws3[1]:
        cell.fill = header_fill
        cell.font = header_font
    for c in (analysis.statistical_output or {}).get("significant_correlations", []):
        ws3.append([
            "Correlation",
            f"{c['feature_a']} vs {c['feature_b']}",
            f"r={c['pearson_r']}, p={c['p_value']}, n={c.get('sample_size')}, strength={c.get('strength')}, practical={c.get('is_practically_significant')}",
        ])
    for f in insights.get("key_findings", []):
        ws3.append(["Finding", f.get("title", ""), f.get("detail", "")])
    for r in insights.get("recommendations", []):
        ws3.append([f"Recommendation ({r.get('priority', 'Medium')})", r.get("title", ""), r.get("action", "")])

    # Sheet 4: Cleaned Data Sample (up to 1000 rows)
    if dataset.cleaned_path and Path(dataset.cleaned_path).exists():
        ws4 = wb.create_sheet("Cleaned Data")
        df = load_dataset(dataset.cleaned_path, "csv").head(1000)
        ws4.append([str(c) for c in df.columns])
        for cell in ws4[1]:
            cell.fill = header_fill
            cell.font = header_font
        for _, row in df.iterrows():
            ws4.append([None if pd.isna(v) else neutralize_formula_cell(v) for v in row.tolist()])

    wb.save(str(output_path))
    return str(output_path)
