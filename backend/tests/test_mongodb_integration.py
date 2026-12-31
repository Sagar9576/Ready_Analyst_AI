"""Tests for MongoDB Atlas integration, user isolation, pagination, graceful fallback, and CORS config."""

import uuid
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app
from app.services.mongo_service import MongoService, mongo_service

client = TestClient(app)


class _InMemoryCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, field, direction):
        self._docs.sort(key=lambda d: d.get(field), reverse=(direction == -1))
        return self

    def skip(self, n):
        self._docs = self._docs[n:]
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __iter__(self):
        return iter(self._docs)


class _InMemoryCollection:
    def __init__(self):
        self.docs = []
        self.indexes = []

    def create_index(self, keys, **kwargs):
        self.indexes.append((keys, kwargs))

    def insert_one(self, doc):
        stored = dict(doc)
        stored["_id"] = str(uuid.uuid4())
        self.docs.append(stored)

        class _Res:
            inserted_id = stored["_id"]

        return _Res()

    def update_one(self, filt, update):
        for d in self.docs:
            if all(d.get(k) == v for k, v in filt.items()):
                if "$set" in update:
                    d.update(update["$set"])
                break

    def find(self, query):
        matched = [d for d in self.docs if all(d.get(k) == v for k, v in query.items())]
        return _InMemoryCursor(matched)


class _InMemoryMongoDB(dict):
    def __getitem__(self, name):
        if name not in self:
            super().__setitem__(name, _InMemoryCollection())
        return super().__getitem__(name)


def _register_and_login(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Password@123"
    reg = client.post("/api/auth/register", json={"email": email, "full_name": prefix, "password": password})
    assert reg.status_code in (200, 201), reg.text
    token = reg.json()["access_token"]
    user_id = reg.json()["user"]["id"]
    return {"Authorization": f"Bearer {token}"}, user_id


def test_mongo_graceful_fallback_and_no_credential_exposure():
    svc = MongoService()
    assert svc.connect(uri_override="") is False
    st = svc.get_status()
    assert st["configured"] is False
    assert st["connected"] is False
    assert "uri" not in st

    # Health endpoint never exposes secrets and remains 200 even when MongoDB is not configured
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert "mongodb" in body
    assert "uri" not in body["mongodb"]


def test_mongo_repository_user_isolation_pagination_and_activity_api():
    fake_db = _InMemoryMongoDB()
    prev_db = mongo_service._db
    prev_conn = mongo_service._connected
    try:
        mongo_service.attach_database(fake_db)

        headers_a, uid_a = _register_and_login("mongo_a")
        headers_b, uid_b = _register_and_login("mongo_b")

        # Conversations isolated per user
        mongo_service.save_conversation_turn(uid_a, "an-1", "user", "What drove revenue?")
        mongo_service.save_conversation_turn(uid_a, "an-1", "assistant", "Laptops led revenue.")
        mongo_service.save_conversation_turn(uid_b, "an-2", "user", "Private question B")

        conv_a = mongo_service.list_conversations(uid_a, analysis_id="an-1", limit=10)
        conv_b = mongo_service.list_conversations(uid_b, analysis_id="an-2", limit=10)
        assert len(conv_a) == 2
        assert len(conv_b) == 1
        assert all(c["user_id"] == uid_a for c in conv_a)

        # Agent execution history & feedback mirror
        assert mongo_service.save_agent_execution(uid_a, "an-1", "DataPrepAgent", "completed", "96.4/100", 120)
        assert mongo_service.save_feedback_doc(
            uid_a,
            {"id": "fb-1", "category": "feature_request", "title": "Test", "description": "Details here"},
        )
        assert mongo_service.update_feedback_doc("fb-1", status_val="planned")

        # Activity API enforces auth + strict per-user isolation + pagination
        assert client.get("/api/activity").status_code == 401

        mongo_service.log_activity(uid_a, "dataset_uploaded", {"rows": 100})
        mongo_service.log_activity(uid_a, "ai_analyst_query", {"analysis_id": "an-1"})
        mongo_service.log_activity(uid_b, "dataset_uploaded", {"rows": 50})

        act_a = client.get("/api/activity?limit=1", headers=headers_a)
        assert act_a.status_code == 200
        assert len(act_a.json()["items"]) == 1
        assert act_a.json()["items"][0]["user_id"] == uid_a

        act_b = client.get("/api/activity", headers=headers_b)
        assert act_b.status_code == 200
        assert len(act_b.json()["items"]) == 1
        assert act_b.json()["items"][0]["user_id"] == uid_b
    finally:
        mongo_service._db = prev_db
        mongo_service._connected = prev_conn


def test_frontend_url_automatically_extends_cors_origins():
    s = Settings(
        frontend_url="https://ready-analyst-ai.vercel.app/",
        cors_origins="http://localhost:5173",
    )
    assert "https://ready-analyst-ai.vercel.app" in s.cors_origin_list
    assert "http://localhost:5173" in s.cors_origin_list
