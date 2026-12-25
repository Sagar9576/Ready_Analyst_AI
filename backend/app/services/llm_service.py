import json
import logging
from typing import Any, Dict, Optional
from app.config import get_settings

logger = logging.getLogger(__name__)


class LLMService:
    """Wrapper around Google Gemini API with safe structured JSON and graceful fallback."""

    def __init__(self):
        self.settings = get_settings()
        self._client = None
        if self.settings.gemini_api_key and self.settings.gemini_api_key != "your-gemini-api-key-here":
            try:
                from google import genai

                self._client = genai.Client(api_key=self.settings.gemini_api_key)
            except Exception as exc:
                logger.warning("Failed to initialize Gemini client: %s", exc)
                self._client = None

    @property
    def is_available(self) -> bool:
        return self._client is not None

    def generate_text(self, prompt: str, system_instruction: Optional[str] = None) -> Optional[str]:
        if not self._client:
            return None
        try:
            config = {}
            if system_instruction:
                config["system_instruction"] = system_instruction
            response = self._client.models.generate_content(
                model=self.settings.gemini_model,
                contents=prompt,
                config=config if config else None,
            )
            return response.text.strip() if response and response.text else None
        except Exception as exc:
            logger.warning("Gemini generate_text failed: %s", exc)
            return None

    def generate_json(self, prompt: str, system_instruction: Optional[str] = None) -> Optional[Dict[str, Any]]:
        if not self._client:
            return None
        try:
            config: Dict[str, Any] = {"response_mime_type": "application/json"}
            if system_instruction:
                config["system_instruction"] = system_instruction
            response = self._client.models.generate_content(
                model=self.settings.gemini_model,
                contents=prompt,
                config=config,
            )
            if not response or not response.text:
                return None
            return json.loads(response.text)
        except Exception as exc:
            logger.warning("Gemini generate_json failed: %s", exc)
            return None


llm_service = LLMService()
