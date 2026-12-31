import json
import logging
from typing import Any, Dict, Optional
import httpx
from app.config import get_settings

logger = logging.getLogger(__name__)


class LLMService:
    """Zero-cost Local LLM wrapper (Ollama primary) with optional Gemini and deterministic Python fallback."""

    def __init__(self):
        self.settings = get_settings()
        self._gemini_client = None
        self._ollama_ready = False
        self.active_provider = "deterministic"
        self.active_model = "python-deterministic"

        # 1. Try zero-cost local Ollama first
        if self.settings.llm_provider.lower() == "ollama":
            try:
                r = httpx.get(f"{self.settings.ollama_base_url.rstrip('/')}/api/tags", timeout=1.5)
                if r.status_code == 200:
                    self._ollama_ready = True
                    self.active_provider = "ollama"
                    self.active_model = self.settings.ollama_model
            except Exception:
                self._ollama_ready = False

        # 2. Optional Gemini fallback ONLY if user explicitly configured a key
        if not self._ollama_ready and self.settings.gemini_api_key and self.settings.gemini_api_key != "your-gemini-api-key-here":
            try:
                from google import genai

                self._gemini_client = genai.Client(api_key=self.settings.gemini_api_key)
                self.active_provider = "gemini"
                self.active_model = self.settings.gemini_model
            except Exception as exc:
                logger.warning("Optional Gemini client unavailable: %s", exc)
                self._gemini_client = None

    @property
    def is_available(self) -> bool:
        return self._ollama_ready or (self._gemini_client is not None)

    def generate_text(self, prompt: str, system_instruction: Optional[str] = None) -> Optional[str]:
        if self._ollama_ready:
            try:
                payload: Dict[str, Any] = {
                    "model": self.settings.ollama_model,
                    "prompt": f"{system_instruction}\n\n{prompt}" if system_instruction else prompt,
                    "stream": False,
                }
                resp = httpx.post(
                    f"{self.settings.ollama_base_url.rstrip('/')}/api/generate",
                    json=payload,
                    timeout=25.0,
                )
                if resp.status_code == 200:
                    text = resp.json().get("response", "").strip()
                    if text:
                        return text
            except Exception as exc:
                logger.warning("Ollama generate_text failed, falling back to deterministic mode: %s", exc)

        if self._gemini_client:
            try:
                config = {"system_instruction": system_instruction} if system_instruction else None
                response = self._gemini_client.models.generate_content(
                    model=self.settings.gemini_model,
                    contents=prompt,
                    config=config,
                )
                return response.text.strip() if response and response.text else None
            except Exception as exc:
                logger.warning("Gemini generate_text failed: %s", exc)
        return None

    def generate_json(self, prompt: str, system_instruction: Optional[str] = None) -> Optional[Dict[str, Any]]:
        if self._ollama_ready:
            try:
                payload: Dict[str, Any] = {
                    "model": self.settings.ollama_model,
                    "prompt": f"{system_instruction}\n\n{prompt}" if system_instruction else prompt,
                    "format": "json",
                    "stream": False,
                }
                resp = httpx.post(
                    f"{self.settings.ollama_base_url.rstrip('/')}/api/generate",
                    json=payload,
                    timeout=25.0,
                )
                if resp.status_code == 200:
                    raw = resp.json().get("response", "").strip()
                    if raw:
                        return json.loads(raw)
            except Exception as exc:
                logger.warning("Ollama generate_json failed: %s", exc)

        if self._gemini_client:
            try:
                config: Dict[str, Any] = {"response_mime_type": "application/json"}
                if system_instruction:
                    config["system_instruction"] = system_instruction
                response = self._gemini_client.models.generate_content(
                    model=self.settings.gemini_model,
                    contents=prompt,
                    config=config,
                )
                if response and response.text:
                    return json.loads(response.text)
            except Exception as exc:
                logger.warning("Gemini generate_json failed: %s", exc)
        return None


llm_service = LLMService()
