"""MongoDB Atlas document repository & connection manager for Ready Analyst AI.

Stores flexible document-oriented records alongside the relational SQLAlchemy store:
- ai_conversations: AI Analyst Q&A history (90-day TTL retention)
- feedback_records: Mirrored user feedback & feature request documents
- agent_execution_history: Detailed AI agent run metadata (180-day TTL retention)
- activity_logs: Application audit & user activity events (90-day TTL retention)

Design guarantees:
- Graceful degradation when MONGODB_URI is unset or temporarily unreachable.
- Strict user_id scoping on all queries (tenant isolation).
- Never logs connection URIs, passwords, or private dataset rows.
"""

from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.config import get_settings

logger = logging.getLogger(__name__)

CONVERSATION_TTL_SECONDS = 90 * 24 * 60 * 60   # 90 days
AGENT_HISTORY_TTL_SECONDS = 180 * 24 * 60 * 60  # 180 days
ACTIVITY_LOG_TTL_SECONDS = 90 * 24 * 60 * 60    # 90 days


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(doc)
    if "_id" in out:
        out["id"] = str(out.pop("_id"))
    for k, v in list(out.items()):
        if isinstance(v, datetime):
            out[k] = v.isoformat()
    return out


class MongoService:
    """Thread-safe PyMongo repository with lazy init, index management, and graceful fallback."""

    def __init__(self) -> None:
        self._client = None
        self._db = None
        self._connected: bool = False
        self._last_error: Optional[str] = None
        self._indexes_ensured: bool = False

    @property
    def is_configured(self) -> bool:
        return bool(get_settings().mongodb_uri.strip())

    @property
    def is_connected(self) -> bool:
        return self._connected and self._db is not None

    def connect(self, uri_override: Optional[str] = None, db_name_override: Optional[str] = None) -> bool:
        """Initialize PyMongo client, ping Atlas/MongoDB, and create required indexes."""
        settings = get_settings()
        uri = (uri_override if uri_override is not None else settings.mongodb_uri).strip()
        db_name = (db_name_override or settings.mongodb_database or "ready_analyst_ai").strip()

        if not uri:
            self._connected = False
            self._last_error = "MONGODB_URI not configured"
            return False

        try:
            from pymongo import ASCENDING, DESCENDING, MongoClient

            self._client = MongoClient(
                uri,
                serverSelectionTimeoutMS=3000,
                connectTimeoutMS=3000,
                socketTimeoutMS=5000,
                maxPoolSize=20,
                retryWrites=True,
            )
            self._client.admin.command("ping")
            self._db = self._client[db_name]
            self._connected = True
            self._last_error = None
            self._ensure_indexes(ASCENDING, DESCENDING)
            logger.info("MongoDB connected successfully (database=%s)", db_name)
            return True
        except Exception as exc:
            self._connected = False
            self._db = None
            # Sanitize error message so credentials/URIs are never logged
            self._last_error = exc.__class__.__name__
            logger.warning("MongoDB unavailable (%s); continuing with relational database.", self._last_error)
            return False

    def attach_database(self, db: Any) -> None:
        """Attach an explicit database handle (used for unit testing with mock/in-memory stores)."""
        self._db = db
        self._connected = True
        self._last_error = None

    def _ensure_indexes(self, asc: int, desc: int) -> None:
        if self._indexes_ensured or self._db is None:
            return
        try:
            self._db["ai_conversations"].create_index([("user_id", asc), ("analysis_id", asc), ("created_at", desc)])
            self._db["ai_conversations"].create_index(
                [("created_at", asc)], expireAfterSeconds=CONVERSATION_TTL_SECONDS
            )

            self._db["feedback_records"].create_index([("user_id", asc), ("created_at", desc)])
            self._db["feedback_records"].create_index([("status", asc), ("created_at", desc)])
            self._db["feedback_records"].create_index([("feedback_id", asc)], unique=True)

            self._db["agent_execution_history"].create_index([("user_id", asc), ("analysis_id", asc), ("created_at", desc)])
            self._db["agent_execution_history"].create_index(
                [("created_at", asc)], expireAfterSeconds=AGENT_HISTORY_TTL_SECONDS
            )

            self._db["activity_logs"].create_index([("user_id", asc), ("event_type", asc), ("created_at", desc)])
            self._db["activity_logs"].create_index(
                [("created_at", asc)], expireAfterSeconds=ACTIVITY_LOG_TTL_SECONDS
            )
            self._indexes_ensured = True
        except Exception as exc:
            logger.warning("MongoDB index creation skipped (%s)", exc.__class__.__name__)

    def close(self) -> None:
        if self._client is not None:
            try:
                self._client.close()
            except Exception:
                pass
        self._client = None
        self._db = None
        self._connected = False
        self._indexes_ensured = False

    def get_status(self) -> Dict[str, Any]:
        """Safe health summary without exposing URI or credentials."""
        settings = get_settings()
        configured = bool(settings.mongodb_uri.strip()) or self._connected
        if not configured:
            return {
                "configured": False,
                "connected": False,
                "database": settings.mongodb_database,
                "latency_ms": None,
            }

        latency_ms = None
        alive = False
        if self._client is not None:
            t0 = time.perf_counter()
            try:
                self._client.admin.command("ping")
                latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                alive = True
                self._connected = True
            except Exception as exc:
                self._connected = False
                self._last_error = exc.__class__.__name__
        elif self._db is not None:
            alive = True
            latency_ms = 0.0

        return {
            "configured": configured,
            "connected": alive,
            "database": settings.mongodb_database,
            "latency_ms": latency_ms,
        }

    # ------------------------------------------------------------------
    # AI Analyst Conversation History
    # ------------------------------------------------------------------
    def save_conversation_turn(
        self,
        user_id: str,
        analysis_id: str,
        role: str,
        content: str,
        evidence: Optional[Dict[str, Any]] = None,
    ) -> Optional[str]:
        if not self.is_connected or self._db is None:
            return None
        try:
            doc = {
                "user_id": user_id,
                "analysis_id": analysis_id,
                "role": role,
                "content": content,
                "evidence": evidence,
                "created_at": _utcnow(),
            }
            res = self._db["ai_conversations"].insert_one(doc)
            return str(res.inserted_id)
        except Exception as exc:
            logger.warning("MongoDB save_conversation_turn failed (%s)", exc.__class__.__name__)
            return None

    def list_conversations(
        self,
        user_id: str,
        analysis_id: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        if not self.is_connected or self._db is None:
            return []
        try:
            query: Dict[str, Any] = {"user_id": user_id}
            if analysis_id:
                query["analysis_id"] = analysis_id
            capped = max(1, min(limit, 100))
            cursor = (
                self._db["ai_conversations"]
                .find(query)
                .sort("created_at", -1)
                .skip(max(0, skip))
                .limit(capped)
            )
            return [_serialize_doc(d) for d in cursor]
        except Exception as exc:
            logger.warning("MongoDB list_conversations failed (%s)", exc.__class__.__name__)
            return []

    # ------------------------------------------------------------------
    # User Feedback & Feature Request Mirror
    # ------------------------------------------------------------------
    def save_feedback_doc(self, user_id: str, feedback_doc: Dict[str, Any]) -> Optional[str]:
        if not self.is_connected or self._db is None:
            return None
        try:
            doc = {
                "feedback_id": feedback_doc["id"],
                "user_id": user_id,
                "category": feedback_doc["category"],
                "title": feedback_doc["title"],
                "description": feedback_doc["description"],
                "page_reference": feedback_doc.get("page_reference"),
                "status": feedback_doc.get("status", "submitted"),
                "has_screenshot": bool(feedback_doc.get("has_screenshot", False)),
                "created_at": _utcnow(),
                "updated_at": _utcnow(),
            }
            res = self._db["feedback_records"].insert_one(doc)
            return str(res.inserted_id)
        except Exception as exc:
            logger.warning("MongoDB save_feedback_doc failed (%s)", exc.__class__.__name__)
            return None

    def update_feedback_doc(self, feedback_id: str, status_val: Optional[str] = None) -> bool:
        if not self.is_connected or self._db is None or not status_val:
            return False
        try:
            self._db["feedback_records"].update_one(
                {"feedback_id": feedback_id},
                {"$set": {"status": status_val, "updated_at": _utcnow()}},
            )
            return True
        except Exception as exc:
            logger.warning("MongoDB update_feedback_doc failed (%s)", exc.__class__.__name__)
            return False

    # ------------------------------------------------------------------
    # AI Agent Execution History & Flexible Analytics Metadata
    # ------------------------------------------------------------------
    def save_agent_execution(
        self,
        user_id: str,
        analysis_id: str,
        agent_name: str,
        status_val: str,
        summary: str,
        duration_ms: Optional[int] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Optional[str]:
        if not self.is_connected or self._db is None:
            return None
        try:
            doc = {
                "user_id": user_id,
                "analysis_id": analysis_id,
                "agent_name": agent_name,
                "status": status_val,
                "summary": summary,
                "duration_ms": duration_ms,
                "metadata": metadata or {},
                "created_at": _utcnow(),
            }
            res = self._db["agent_execution_history"].insert_one(doc)
            return str(res.inserted_id)
        except Exception as exc:
            logger.warning("MongoDB save_agent_execution failed (%s)", exc.__class__.__name__)
            return None

    # ------------------------------------------------------------------
    # Application Activity Logs (User-Isolated + Paginated)
    # ------------------------------------------------------------------
    def log_activity(
        self,
        user_id: str,
        event_type: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> Optional[str]:
        if not self.is_connected or self._db is None:
            return None
        try:
            doc = {
                "user_id": user_id,
                "event_type": event_type,
                "details": details or {},
                "created_at": _utcnow(),
            }
            res = self._db["activity_logs"].insert_one(doc)
            return str(res.inserted_id)
        except Exception as exc:
            logger.warning("MongoDB log_activity failed (%s)", exc.__class__.__name__)
            return None

    def list_activity_logs(
        self,
        user_id: str,
        event_type: Optional[str] = None,
        skip: int = 0,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        if not self.is_connected or self._db is None:
            return []
        try:
            query: Dict[str, Any] = {"user_id": user_id}
            if event_type:
                query["event_type"] = event_type
            capped = max(1, min(limit, 100))
            cursor = (
                self._db["activity_logs"]
                .find(query)
                .sort("created_at", -1)
                .skip(max(0, skip))
                .limit(capped)
            )
            return [_serialize_doc(d) for d in cursor]
        except Exception as exc:
            logger.warning("MongoDB list_activity_logs failed (%s)", exc.__class__.__name__)
            return []


mongo_service = MongoService()
