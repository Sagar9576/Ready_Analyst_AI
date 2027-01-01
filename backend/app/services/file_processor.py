from collections import OrderedDict
from dataclasses import dataclass
from datetime import date, datetime
import gzip
import json
import logging
from pathlib import Path
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

CHUNK_SIZE = 50_000
MAX_PREVIEW_CACHE_ENTRIES = 8
MAX_PREVIEW_CACHE_BYTES = 64 * 1024 * 1024  # 64 MB ceiling
PREVIEW_CACHE_TTL_SECONDS = 600.0  # 10 minutes
MAX_PERSISTED_BLOB_BYTES = 15 * 1024 * 1024  # 15 MB compressed ceiling (~50 MB raw CSV/Excel)


@dataclass
class _PreviewCacheEntry:
    user_id: str
    dataset_id: str
    version: str
    path_str: str
    mtime_ns: int
    file_size: int
    memory_bytes: int
    cached_at: float
    df: pd.DataFrame


class _BoundedPreviewCache:
    """Thread-safe, user-isolated LRU cache for original & cleaned DataFrames used by Data Explorer."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._entries: "OrderedDict[Tuple[str, str, str], _PreviewCacheEntry]" = OrderedDict()
        self._total_bytes = 0

    def _evict_key_unlocked(self, key: Tuple[str, str, str]) -> None:
        entry = self._entries.pop(key, None)
        if entry is not None:
            self._total_bytes = max(0, self._total_bytes - entry.memory_bytes)

    def _evict_expired_unlocked(self, now: float) -> None:
        expired = [k for k, e in self._entries.items() if (now - e.cached_at) > PREVIEW_CACHE_TTL_SECONDS]
        for k in expired:
            self._evict_key_unlocked(k)

    def get(
        self, user_id: str, dataset_id: str, version: str, path_str: str, mtime_ns: int, file_size: int
    ) -> Optional[pd.DataFrame]:
        key = (user_id, dataset_id, version)
        now = time.monotonic()
        with self._lock:
            self._evict_expired_unlocked(now)
            entry = self._entries.get(key)
            if entry is None:
                return None
            if entry.path_str != path_str or entry.mtime_ns != mtime_ns or entry.file_size != file_size:
                self._evict_key_unlocked(key)
                return None
            self._entries.move_to_end(key)
            return entry.df

    def put(
        self, user_id: str, dataset_id: str, version: str, path_str: str, mtime_ns: int, file_size: int, df: pd.DataFrame
    ) -> None:
        try:
            mem_bytes = int(df.memory_usage(deep=False).sum())
        except Exception:
            mem_bytes = max(1, file_size)
        if mem_bytes > MAX_PREVIEW_CACHE_BYTES // 2:
            return
        key = (user_id, dataset_id, version)
        now = time.monotonic()
        with self._lock:
            self._evict_expired_unlocked(now)
            if key in self._entries:
                self._evict_key_unlocked(key)
            while self._entries and (
                len(self._entries) >= MAX_PREVIEW_CACHE_ENTRIES
                or (self._total_bytes + mem_bytes) > MAX_PREVIEW_CACHE_BYTES
            ):
                oldest = next(iter(self._entries))
                self._evict_key_unlocked(oldest)
            self._entries[key] = _PreviewCacheEntry(
                user_id=user_id,
                dataset_id=dataset_id,
                version=version,
                path_str=path_str,
                mtime_ns=mtime_ns,
                file_size=file_size,
                memory_bytes=mem_bytes,
                cached_at=now,
                df=df,
            )
            self._total_bytes += mem_bytes

    def invalidate(self, dataset_id: str) -> None:
        with self._lock:
            keys = [k for k in self._entries if k[1] == dataset_id]
            for k in keys:
                self._evict_key_unlocked(k)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._total_bytes = 0


_preview_cache = _BoundedPreviewCache()


def invalidate_preview_cache(dataset_id: str) -> None:
    """Remove cached preview frames for a dataset after re-cleaning, rebuild, or deletion."""
    _preview_cache.invalidate(dataset_id)


def _deduplicate_columns(raw_columns: Any) -> List[str]:
    """Ensure every column name is non-empty, trimmed, and unique to prevent dict/Series collisions."""
    seen: Dict[str, int] = {}
    cleaned: List[str] = []
    for idx, col in enumerate(raw_columns):
        base = str(col).strip()
        if not base or base.lower() == "nan":
            base = f"column_{idx + 1}"
        count = seen.get(base, 0)
        if count == 0:
            seen[base] = 1
            cleaned.append(base)
        else:
            candidate = f"{base}_{count + 1}"
            while candidate in seen:
                count += 1
                candidate = f"{base}_{count + 1}"
            seen[base] = count + 1
            seen[candidate] = 1
            cleaned.append(candidate)
    return cleaned


def _is_missing_scalar(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, (float, np.floating)):
        return bool(np.isnan(value) or np.isinf(value))
    try:
        res = pd.isna(value)
        if isinstance(res, (bool, np.bool_)):
            return bool(res)
    except Exception:
        pass
    return False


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
    if isinstance(value, (pd.Timestamp, datetime, date)):
        try:
            if pd.isna(value):
                return None
        except Exception:
            pass
        return value.isoformat()
    if isinstance(value, float):
        if np.isnan(value) or np.isinf(value):
            return None
        return round(value, 6)
    if isinstance(value, (list, dict, tuple, np.ndarray)):
        return str(value)
    return value


def sanitize_records(df: pd.DataFrame, max_rows: int = 100) -> List[Dict[str, Any]]:
    """Serialize up to max_rows into JSON-safe dicts using positional indexing (safe with 100+ cols & mixed types)."""
    subset = df.iloc[:max_rows]
    col_names = _deduplicate_columns(subset.columns)
    records: List[Dict[str, Any]] = []
    n_rows = len(subset)
    n_cols = len(col_names)
    for r_idx in range(n_rows):
        rec: Dict[str, Any] = {}
        for c_idx in range(n_cols):
            val = subset.iloc[r_idx, c_idx]
            if _is_missing_scalar(val):
                rec[col_names[c_idx]] = None
            else:
                rec[col_names[c_idx]] = safe_to_python(val)
        records.append(rec)
    return records


def load_dataset(file_path: str, file_type: Optional[str] = None) -> pd.DataFrame:
    """Securely load CSV, XLSX, XLS, or JSON into a DataFrame with chunked CSV support."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Dataset file not found: {file_path}")

    ext = (file_type or path.suffix.lstrip(".")).lower()

    if ext == "csv":
        file_size = path.stat().st_size
        # Use chunked reading for large CSVs (> 10 MB)
        if file_size > 10 * 1024 * 1024:
            chunks = []
            try:
                for chunk in pd.read_csv(path, chunksize=CHUNK_SIZE, low_memory=False):
                    chunks.append(chunk)
            except UnicodeDecodeError:
                chunks = []
                for chunk in pd.read_csv(path, chunksize=CHUNK_SIZE, encoding="latin-1", low_memory=False):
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
            list_val = next((v for v in raw.values() if isinstance(v, list)), None)
            if list_val is not None:
                df = pd.json_normalize(list_val)
            else:
                df = pd.json_normalize([raw])
        else:
            raise ValueError("Unsupported JSON structure. Expected an array of objects or a JSON object.")
    else:
        raise ValueError(f"Unsupported file type: {ext}")

    df.columns = _deduplicate_columns(df.columns)
    return df


def load_dataset_cached(
    user_id: str, dataset_id: str, version: str, file_path: str, file_type: Optional[str] = None
) -> pd.DataFrame:
    """Load dataset with bounded, mtime/size-validated, user-isolated caching for fast paging/sorting."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Dataset file not found: {file_path}")
    st = path.stat()
    cached = _preview_cache.get(user_id, dataset_id, version, str(path), st.st_mtime_ns, st.st_size)
    if cached is not None:
        return cached
    df = load_dataset(str(path), file_type)
    _preview_cache.put(user_id, dataset_id, version, str(path), st.st_mtime_ns, st.st_size, df)
    return df


def save_dataframe(df: pd.DataFrame, target_path: Path) -> str:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(target_path, index=False)
    return str(target_path)


def persist_dataset_file_blob(db: Any, dataset_id: str, version: str, file_path: Path, file_type: str) -> bool:
    """Persist a bounded gzip-compressed copy of original/cleaned file in DB inside an isolated savepoint."""
    from app.models import DatasetFileBlob

    try:
        path = Path(file_path)
        if not path.is_file():
            return False
        raw_bytes = path.read_bytes()
        if not raw_bytes:
            return False
        compressed = gzip.compress(raw_bytes, compresslevel=6)
        if len(compressed) > MAX_PERSISTED_BLOB_BYTES:
            logger.warning(
                "Skipping DB blob persistence for dataset=%s version=%s (compressed %d bytes > limit %d)",
                dataset_id,
                version,
                len(compressed),
                MAX_PERSISTED_BLOB_BYTES,
            )
            return False
        with db.begin_nested():
            existing = (
                db.query(DatasetFileBlob)
                .filter(DatasetFileBlob.dataset_id == dataset_id, DatasetFileBlob.version == version)
                .first()
            )
            if existing:
                existing.file_type = file_type
                existing.compressed_data = compressed
                existing.original_size_bytes = len(raw_bytes)
            else:
                db.add(
                    DatasetFileBlob(
                        dataset_id=dataset_id,
                        version=version,
                        file_type=file_type,
                        compressed_data=compressed,
                        original_size_bytes=len(raw_bytes),
                    )
                )
            db.flush()
        return True
    except Exception as exc:
        logger.warning("Could not persist DB blob for dataset=%s version=%s: %s", dataset_id, version, exc)
        return False


def has_dataset_file_blob(db: Any, dataset_id: str, version: str) -> bool:
    from app.models import DatasetFileBlob

    try:
        row = (
            db.query(DatasetFileBlob.id)
            .filter(DatasetFileBlob.dataset_id == dataset_id, DatasetFileBlob.version == version)
            .first()
        )
        return row is not None
    except Exception:
        return False


def restore_dataset_file_from_blob(db: Any, dataset_id: str, version: str, target_path: Path) -> bool:
    """Restore a missing local dataset file from its persistent DB blob into a valid local storage path."""
    from app.models import DatasetFileBlob

    try:
        blob = (
            db.query(DatasetFileBlob)
            .filter(DatasetFileBlob.dataset_id == dataset_id, DatasetFileBlob.version == version)
            .first()
        )
        if not blob or not blob.compressed_data:
            return False
        raw_bytes = gzip.decompress(blob.compressed_data)
        if not raw_bytes:
            return False
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(raw_bytes)
        return target_path.is_file() and target_path.stat().st_size > 0
    except Exception as exc:
        logger.warning("Failed to hydrate dataset=%s version=%s from DB blob: %s", dataset_id, version, exc)
        return False


def ensure_dataset_file_on_disk(db: Any, dataset: Any, version: str, storage_root: Path) -> Optional[Path]:
    """Canonical storage resolver for original & cleaned files.

    1. Verifies separate canonical directories: storage/uploads/ (original) vs storage/cleaned/ (cleaned).
    2. Checks recorded DB path first; if missing (e.g. moved container or restart), checks canonical runtime path.
    3. If absent on disk, hydrates from persistent DB blob into the canonical runtime path and updates DB path.
    4. Never overwrites the original file with cleaned data and never falls back from cleaned to original.
    """
    from app.security import sanitize_filename

    if version == "original":
        safe_name = sanitize_filename(getattr(dataset, "original_filename", None) or f"dataset.{getattr(dataset, 'file_type', 'csv') or 'csv'}")
        canonical_dir = storage_root / "uploads"
        canonical_path = canonical_dir / f"{dataset.id}_{safe_name}"
        recorded_path = Path(dataset.original_path) if getattr(dataset, "original_path", None) else None

        # 1. Exact recorded path exists on disk
        if recorded_path and recorded_path.is_file() and recorded_path.stat().st_size > 0:
            # Backfill DB blob lazily if this file exists on disk but predates persistent blob storage
            if not has_dataset_file_blob(db, dataset.id, "original"):
                if persist_dataset_file_blob(db, dataset.id, "original", recorded_path, getattr(dataset, "file_type", "csv") or "csv"):
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()
            return recorded_path

        # 2. Canonical runtime path or matching prefix in current storage/uploads/
        if canonical_path.is_file() and canonical_path.stat().st_size > 0:
            if dataset.original_path != str(canonical_path):
                dataset.original_path = str(canonical_path)
                db.commit()
            if not has_dataset_file_blob(db, dataset.id, "original"):
                if persist_dataset_file_blob(db, dataset.id, "original", canonical_path, getattr(dataset, "file_type", "csv") or "csv"):
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()
            return canonical_path

        if canonical_dir.is_dir():
            for match in sorted(canonical_dir.glob(f"{dataset.id}_*")):
                if match.is_file() and match.stat().st_size > 0:
                    dataset.original_path = str(match)
                    db.commit()
                    if not has_dataset_file_blob(db, dataset.id, "original"):
                        if persist_dataset_file_blob(db, dataset.id, "original", match, getattr(dataset, "file_type", "csv") or "csv"):
                            try:
                                db.commit()
                            except Exception:
                                db.rollback()
                    return match

        # 3. Hydrate from persistent PostgreSQL/SQLite blob into canonical runtime path
        if restore_dataset_file_from_blob(db, dataset.id, "original", canonical_path):
            dataset.original_path = str(canonical_path)
            db.commit()
            return canonical_path
        return None

    if version == "cleaned":
        canonical_dir = storage_root / "cleaned"
        canonical_path = canonical_dir / f"{dataset.id}_cleaned.csv"
        recorded_path = Path(dataset.cleaned_path) if getattr(dataset, "cleaned_path", None) else None

        # Never confuse original_path with cleaned_path
        if recorded_path and getattr(dataset, "original_path", None) and str(recorded_path) == str(dataset.original_path):
            recorded_path = None

        if recorded_path and recorded_path.is_file() and recorded_path.stat().st_size > 0:
            if not has_dataset_file_blob(db, dataset.id, "cleaned"):
                if persist_dataset_file_blob(db, dataset.id, "cleaned", recorded_path, "csv"):
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()
            return recorded_path

        if canonical_path.is_file() and canonical_path.stat().st_size > 0:
            if dataset.cleaned_path != str(canonical_path):
                dataset.cleaned_path = str(canonical_path)
                db.commit()
            if not has_dataset_file_blob(db, dataset.id, "cleaned"):
                if persist_dataset_file_blob(db, dataset.id, "cleaned", canonical_path, "csv"):
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()
            return canonical_path

        if restore_dataset_file_from_blob(db, dataset.id, "cleaned", canonical_path):
            dataset.cleaned_path = str(canonical_path)
            db.commit()
            return canonical_path
        return None

    return None


def query_dataframe_page(
    df: pd.DataFrame,
    page: int = 1,
    page_size: int = 15,
    search: Optional[str] = None,
    sort_by: Optional[str] = None,
    sort_dir: str = "asc",
) -> Tuple[List[Dict[str, Any]], int, List[str]]:
    """Filter, sort (mixed-type-safe), and paginate a DataFrame without unnecessary full copies."""
    working = df
    columns = [str(c) for c in df.columns]

    if search and search.strip():
        term = search.strip().lower()
        n_rows = len(working)
        if n_rows > 0:
            mask = np.zeros(n_rows, dtype=bool)
            for idx in range(len(working.columns)):
                col_series = working.iloc[:, idx]
                hits = (
                    col_series.astype("string")
                    .str.lower()
                    .str.contains(term, regex=False, na=False)
                    .to_numpy(dtype=bool, na_value=False)
                )
                mask |= hits
                if mask.all():
                    break
            working = working.loc[mask]

    total = int(len(working))
    if sort_by and sort_by in working.columns and total > 1:
        ascending = sort_dir.lower() != "desc"
        try:
            working = working.sort_values(
                by=sort_by,
                ascending=ascending,
                na_position="last",
                kind="mergesort",
            )
        except TypeError:
            # Mixed Python types (e.g., numbers + strings in a noisy column): sort deterministically as strings
            working = working.sort_values(
                by=sort_by,
                ascending=ascending,
                na_position="last",
                kind="mergesort",
                key=lambda s: s.astype("string").str.lower(),
            )

    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = max(1, min(page, total_pages))
    start = (safe_page - 1) * page_size
    page_df = working.iloc[start : start + page_size]
    return sanitize_records(page_df, max_rows=page_size), total, columns
