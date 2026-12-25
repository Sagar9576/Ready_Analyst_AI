import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

CHUNK_SIZE = 50_000


def safe_to_python(value: Any) -> Any:
    """Convert numpy/pandas scalars to JSON-serializable Python primitives."""
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        if np.isnan(value) or np.isinf(value):
            return None
        return round(float(value), 6)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    if isinstance(value, float):
        if np.isnan(value) or np.isinf(value):
            return None
        return round(value, 6)
    return value


def sanitize_records(df: pd.DataFrame, max_rows: int = 100) -> List[Dict[str, Any]]:
    subset = df.head(max_rows).copy()
    records: List[Dict[str, Any]] = []
    for _, row in subset.iterrows():
        rec = {}
        for col in subset.columns:
            val = row[col]
            if pd.isna(val):
                rec[str(col)] = None
            else:
                rec[str(col)] = safe_to_python(val)
        records.append(rec)
    return records


def load_dataset(file_path: str, file_type: Optional[str] = None) -> pd.DataFrame:
    """Securely load CSV, XLSX, XLS, or JSON into a DataFrame with chunked CSV support."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {file_path}")

    ext = (file_type or path.suffix.lstrip(".")).lower()

    if ext == "csv":
        file_size = path.stat().st_size
        # Use chunked reading for large CSVs (> 10 MB)
        if file_size > 10 * 1024 * 1024:
            chunks = []
            for chunk in pd.read_csv(path, chunksize=CHUNK_SIZE, low_memory=False):
                chunks.append(chunk)
            df = pd.concat(chunks, ignore_index=True) if chunks else pd.DataFrame()
        else:
            try:
                df = pd.read_csv(path, low_memory=False)
            except UnicodeDecodeError:
                df = pd.read_csv(path, encoding="latin-1", low_memory=False)
    elif ext in ("xlsx", "xls"):
        df = pd.read_excel(path, engine="openpyxl" if ext == "xlsx" else None)
    elif ext == "json":
        with open(path, "r", encoding="utf-8") as f:
            raw = json.load(f)
        if isinstance(raw, list):
            df = pd.json_normalize(raw)
        elif isinstance(raw, dict):
            # Look for the first list value if wrapped in an object
            list_val = next((v for v in raw.values() if isinstance(v, list)), None)
            if list_val is not None:
                df = pd.json_normalize(list_val)
            else:
                df = pd.json_normalize([raw])
        else:
            raise ValueError("Unsupported JSON structure. Expected an array of objects or a JSON object.")
    else:
        raise ValueError(f"Unsupported file type: {ext}")

    # Clean column names safely
    df.columns = [str(c).strip() for c in df.columns]
    return df


def save_dataframe(df: pd.DataFrame, target_path: Path) -> str:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(target_path, index=False)
    return str(target_path)


def query_dataframe_page(
    df: pd.DataFrame,
    page: int = 1,
    page_size: int = 25,
    search: Optional[str] = None,
    sort_by: Optional[str] = None,
    sort_dir: str = "asc",
) -> Tuple[List[Dict[str, Any]], int, List[str]]:
    working = df.copy()
    if search and search.strip():
        term = search.strip().lower()
        mask = working.astype(str).apply(lambda col: col.str.lower().str.contains(term, regex=False, na=False)).any(axis=1)
        working = working[mask]

    total = len(working)
    if sort_by and sort_by in working.columns:
        working = working.sort_values(by=sort_by, ascending=(sort_dir.lower() != "desc"), na_position="last")

    start = max(0, (page - 1) * page_size)
    page_df = working.iloc[start : start + page_size]
    return sanitize_records(page_df, max_rows=page_size), total, [str(c) for c in df.columns]
