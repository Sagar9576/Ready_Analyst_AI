"""Seed 5 isolated user accounts and 5 realistic domain datasets into Ready Analyst AI."""
from pathlib import Path
from app.agents.orchestrator import orchestrator
from app.config import get_settings
from app.database import SessionLocal, init_db
from app.models import AnalysisRun, Dataset, User
from app.security import hash_password
from app.services.file_processor import load_dataset

DATASETS_DIR = Path(__file__).resolve().parent.parent / "sample_datasets"
DATASETS_DIR.mkdir(parents=True, exist_ok=True)

DEMO_USERS = [
    {
        "email": "sales@Ready Analyst.ai",
        "full_name": "Aarav Sharma (Sales Lead)",
        "password": "Sales@2026",
        "dataset_name": "Regional Sales & Revenue 2025",
        "filename": "1_sales_revenue_2025.csv",
        "csv": """order_id,order_date,region,product,sales_rep,revenue,profit,quantity
S1001,2025-01-08,North,Enterprise Suite,Riya,4800,1680,4
S1002,2025-01-19,South,Pro Analytics,Kabir,2200,660,5
S1003,2025-02-05,East,Starter Pack,Meera,950,285,8
S1004,2025-02-18,West,Enterprise Suite,Arjun,5200,1820,5
S1005,2025-03-04,North,Pro Analytics,Riya,2650,795,6
S1006,2025-03-17,South,Enterprise Suite,Kabir,,1400,4
S1006,2025-03-17,South,Enterprise Suite,Kabir,,1400,4
S1007,2025-04-09,East,Pro Analytics,Meera,2400,720,6
S1008,2025-04-22,West,Starter Pack,Arjun,1100,330,10
S1009,2025-05-06,North,Enterprise Suite,Riya,6100,2135,5
S1010,2025-05-20,South,Starter Pack,Kabir,1250,375,11
S1011,2025-06-11,East,Enterprise Suite,Meera,5800,2030,5
S1012,2025-06-25,West,Pro Analytics,Arjun,2900,870,7
S1013,2025-07-14,North,Enterprise Suite,Riya,18500,6475,15
""",
    },
    {
        "email": "education@Ready Analyst.ai",
        "full_name": "Priya Nair (Academic Dean)",
        "password": "Edu@2026",
        "dataset_name": "Student Performance & Attendance",
        "filename": "2_student_performance.csv",
        "csv": """student_id,exam_date,department,subject,attendance_pct,marks,study_hours
ST01,2025-01-15,Computer Science,Python,94,88,18
ST02,2025-01-15,Computer Science,SQL,89,82,15
ST03,2025-02-15,Data Science,Statistics,96,93,21
ST04,2025-02-15,Data Science,Machine Learning,78,71,11
ST05,2025-03-15,Business,Power BI,91,86,16
ST06,2025-03-15,Business,Excel MIS,,79,13
ST06,2025-03-15,Business,Excel MIS,,79,13
ST07,2025-04-15,Computer Science,Python,62,54,6
ST08,2025-04-15,Data Science,Statistics,98,96,23
ST09,2025-05-15,Business,Power BI,85,81,14
ST10,2025-05-15,Computer Science,SQL,92,89,17
ST11,2025-06-15,Data Science,Machine Learning,95,91,20
ST12,2025-06-15,Business,Excel MIS,88,84,15
""",
    },
    {
        "email": "finance@Ready Analyst.ai",
        "full_name": "Rohan Mehta (Finance HOD)",
        "password": "Finance@2026",
        "dataset_name": "Corporate P&L & Cash Flow 2025",
        "filename": "3_finance_pnl_2025.csv",
        "csv": """ledger_id,report_date,department,category,income,expense,profit,tax_amount
FN01,2025-01-31,Sales,Subscriptions,85000,32000,53000,9540
FN02,2025-02-28,Operations,Cloud Infra,72000,41000,31000,5580
FN03,2025-03-31,Sales,Enterprise,112000,38000,74000,13320
FN04,2025-04-30,Marketing,Paid Media,64000,45000,19000,3420
FN05,2025-05-31,Sales,Subscriptions,98000,,62000,11160
FN05,2025-05-31,Sales,Subscriptions,98000,,62000,11160
FN06,2025-06-30,Operations,Support,76000,39000,37000,6660
FN07,2025-07-31,Sales,Enterprise,128000,42000,86000,15480
FN08,2025-08-31,Marketing,Events,69000,48000,21000,3780
FN09,2025-09-30,Sales,Subscriptions,105000,35000,70000,12600
FN10,2025-10-31,Operations,Cloud Infra,81000,43000,38000,6840
""",
    },
    {
        "email": "hr@Ready Analyst.ai",
        "full_name": "Neha Kapoor (HR Director)",
        "password": "Hr@2026",
        "dataset_name": "Workforce & Counselor MIS Tracker",
        "filename": "4_hr_counselor_mis.csv",
        "csv": """employee_id,review_date,department,role,tenure_months,salary,performance_score,conversions
EMP01,2025-01-20,Counseling,Senior Counselor,28,62000,92,48
EMP02,2025-01-20,Counseling,Junior Counselor,10,38000,78,24
EMP03,2025-02-20,Sales,Account Exec,22,71000,88,41
EMP04,2025-02-20,Analytics,Data Analyst,18,68000,95,36
EMP05,2025-03-20,Counseling,Senior Counselor,34,65000,,52
EMP05,2025-03-20,Counseling,Senior Counselor,34,65000,,52
EMP06,2025-04-20,Sales,Account Exec,15,64000,81,31
EMP07,2025-04-20,Analytics,BI Developer,26,76000,91,39
EMP08,2025-05-20,Counseling,Junior Counselor,8,36000,74,19
EMP09,2025-05-20,Sales,Team Lead,42,92000,96,64
EMP10,2025-06-20,Counseling,Senior Counselor,30,63000,89,46
""",
    },
    {
        "email": "marketing@Ready Analyst.ai",
        "full_name": "Vikram Rao (Growth Manager)",
        "password": "Market@2026",
        "dataset_name": "Digital Campaign & Funnel ROI",
        "filename": "5_marketing_campaigns.csv",
        "csv": """campaign_id,launch_date,channel,region,impressions,clicks,leads,conversions,ad_spend
CMP01,2025-01-10,Google Ads,North,120000,5400,620,145,4200
CMP02,2025-01-24,LinkedIn,West,68000,2800,410,118,5100
CMP03,2025-02-12,Meta Ads,South,155000,6100,540,96,3600
CMP04,2025-02-26,Google Ads,East,132000,5900,680,162,4500
CMP05,2025-03-14,Email,North,45000,3200,390,110,900
CMP06,2025-03-28,LinkedIn,West,74000,,450,130,5400
CMP06,2025-03-28,LinkedIn,West,74000,,450,130,5400
CMP07,2025-04-16,Google Ads,South,148000,6700,790,188,4900
CMP08,2025-05-05,Meta Ads,East,162000,6400,580,104,3800
CMP09,2025-05-22,Email,West,52000,3900,460,136,950
CMP10,2025-06-10,Google Ads,North,175000,7900,920,224,5600
""",
    },
]


def seed():
    init_db()
    settings = get_settings()
    db = SessionLocal()
    try:
        for item in DEMO_USERS:
            # 1. Save sample CSV to sample_datasets/
            sample_path = DATASETS_DIR / item["filename"]
            sample_path.write_text(item["csv"], encoding="utf-8")

            # 2. Create or fetch user
            user = db.query(User).filter(User.email == item["email"]).first()
            if not user:
                user = User(
                    email=item["email"],
                    full_name=item["full_name"],
                    hashed_password=hash_password(item["password"]),
                )
                db.add(user)
                db.commit()
                db.refresh(user)

            # 3. Skip if dataset already seeded for this user
            existing_ds = (
                db.query(Dataset)
                .filter(Dataset.user_id == user.id, Dataset.original_filename == item["filename"])
                .first()
            )
            if existing_ds:
                print(f"[SKIP] {user.email} already has {item['filename']}")
                continue

            ds = Dataset(
                user_id=user.id,
                name=item["dataset_name"],
                original_filename=item["filename"],
                file_type="csv",
                file_size_bytes=sample_path.stat().st_size,
                original_path="",
            )
            db.add(ds)
            db.flush()

            upload_path = settings.storage_path / "uploads" / f"{ds.id}_{item['filename']}"
            upload_path.write_text(item["csv"], encoding="utf-8")
            df = load_dataset(str(upload_path), "csv")
            ds.original_path = str(upload_path)
            ds.row_count = len(df)
            ds.column_count = len(df.columns)

            run = AnalysisRun(dataset_id=ds.id, user_id=user.id, status="pending", progress_percent=0)
            db.add(run)
            db.commit()
            db.refresh(run)

            orchestrator.run_workflow(run.id)
            print(f"[OK] Seeded {user.email} -> {item['dataset_name']} (Analysis {run.id})")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
