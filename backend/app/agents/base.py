from dataclasses import dataclass, field
from typing import Any, Dict


@dataclass
class AgentOutput:
    agent_name: str
    step_number: int
    summary: str
    reasoning: str
    data: Dict[str, Any] = field(default_factory=dict)


class BaseAgent:
    step_number: int = 0
    agent_name: str = "BaseAgent"
    task_description: str = "Processing"

    def run(self, context: Dict[str, Any]) -> AgentOutput:
        raise NotImplementedError
