from pathlib import Path
import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from app.config import get_settings
from app.models import AnalysisRun, Dataset
from app.services.file_processor import load_dataset


def generate_pdf_report(analysis: AnalysisRun, dataset: Dataset) -> str:
    settings = get_settings()
    output_path = settings.storage_path / "reports" / f"Ready Analyst_Report_{analysis.id[:8]}.pdf"
    doc = SimpleDocTemplate(str(output_path), pagesize=letter, rightMargin=42, leftMargin=42, topMargin=42, bottomMargin=42)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleCustom", parent=styles["Title"], textColor=colors.HexColor("#1e293b"), fontSize=20, spaceAfter=12)
    h2_style = ParagraphStyle("H2Custom", parent=styles["Heading2"], textColor=colors.HexColor("#2563eb"), spaceBefore=14, spaceAfter=6)
    body_style = styles["BodyText"]

    story = []
    story.append(Paragraph("Ready Analyst AI — Executive Analytics Report", title_style))
    story.append(Paragraph(f"<b>Dataset:</b> {dataset.name} ({dataset.original_filename})", body_style))
    story.append(Paragraph(f"<b>Detected Domain:</b> {analysis.detected_domain} | <b>Data Quality Score:</b> {analysis.data_quality_score}/100", body_style))
    story.append(Spacer(1, 12))

    # Executive Summary
    insights = analysis.insights_output or {}
    story.append(Paragraph("1. Executive Summary", h2_style))
    story.append(Paragraph(insights.get("executive_summary", "Analysis completed."), body_style))

    # KPI Table
    understanding = analysis.understanding_output or {}
    cleaning = analysis.cleaning_output or {}
    story.append(Paragraph("2. Dataset & Quality Overview", h2_style))
    kpi_data = [
        ["Metric", "Value"],
        ["Total Records (Original)", f"{understanding.get('row_count', 0):,}"],
        ["Total Records (Cleaned)", f"{cleaning.get('rows_after', 0):,}"],
        ["Total Columns", str(understanding.get("column_count", 0))],
        ["Missing Values Detected", f"{cleaning.get('total_missing_before', 0):,}"],
        ["Duplicate Records Removed", f"{cleaning.get('duplicate_count', 0):,}"],
        ["Outliers Flagged (IQR)", f"{cleaning.get('total_outliers', 0):,}"],
        ["Data Quality Score", f"{analysis.data_quality_score}/100"],
    ]
    tbl = Table(kpi_data, colWidths=[240, 260])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(tbl)

    # Key Findings
    story.append(Paragraph("3. Key Findings & Patterns", h2_style))
    for item in insights.get("key_findings", []):
        story.append(Paragraph(f"• <b>{item.get('title', '')}</b>: {item.get('detail', '')}", body_style))
        story.append(Spacer(1, 4))

    # Recommendations
    story.append(Paragraph("4. Actionable Recommendations", h2_style))
    for rec in insights.get("recommendations", []):
        story.append(Paragraph(f"• <b>[{rec.get('priority', 'Medium')}] {rec.get('title', '')}</b>: {rec.get('action', '')}", body_style))
        story.append(Spacer(1, 4))

    # Statistical Limitations
    limitations = insights.get("statistical_limitations", [])
    if limitations:
        story.append(Paragraph("5. Statistical Limitations", h2_style))
        for lim in limitations:
            story.append(Paragraph(f"• {lim}", body_style))

    doc.build(story)
    return str(output_path)


def generate_excel_report(analysis: AnalysisRun, dataset: Dataset) -> str:
    settings = get_settings()
    output_path = settings.storage_path / "reports" / f"Ready Analyst_Report_{analysis.id[:8]}.xlsx"
    wb = Workbook()

    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    # Sheet 1: Executive Summary
    ws1 = wb.active
    ws1.title = "Executive Summary"
    insights = analysis.insights_output or {}
    understanding = analysis.understanding_output or {}
    cleaning = analysis.cleaning_output or {}

    rows = [
        ["Ready Analyst AI Report", dataset.name],
        ["Detected Domain", analysis.detected_domain],
        ["Data Quality Score", f"{analysis.data_quality_score}/100"],
        ["Original Rows", understanding.get("row_count", 0)],
        ["Cleaned Rows", cleaning.get("rows_after", 0)],
        ["Total Columns", understanding.get("column_count", 0)],
        ["Missing Values (Before)", cleaning.get("total_missing_before", 0)],
        ["Duplicates Removed", cleaning.get("duplicate_count", 0)],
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

    # Sheet 3: Insights & Recommendations
    ws3 = wb.create_sheet("Insights & Actions")
    ws3.append(["Type", "Title", "Detail / Action"])
    for cell in ws3[1]:
        cell.fill = header_fill
        cell.font = header_font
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
            ws4.append([None if pd.isna(v) else v for v in row.tolist()])

    wb.save(str(output_path))
    return str(output_path)
