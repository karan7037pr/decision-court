"""B2: the exact JSON shapes agents must return.

The gateway sends each model's JSON schema to the LLM (strict structured
output) and validates the reply with Pydantic. If the reply doesn't fit,
the gateway retries once with the validation error.

Rules for strict mode:
- extra="forbid" -> "additionalProperties": false (required by strict mode)
- every field required, no defaults
- no min/max constraints in the schema (not all providers support them);
  ranges are enforced in code with validators instead

Speeches and jury-room talk are plain text, so they have no schema.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


SafetyCategory = Literal["ok", "crisis", "medical", "harmful", "unclear"]


class SafetyOut(_Strict):
    """Before filing: may this question go to court?"""
    category: SafetyCategory


class IntakeQuestion(_Strict):
    question: str
    example: str   # a short sample answer, shown as a hint in the empty field


class IntakeQuestionsOut(_Strict):
    """Before filing: what the court needs to know about THIS decision."""
    questions: list[IntakeQuestion]


class CaseFactsOut(_Strict):
    """Intake: the user's answers rewritten as short, neutral facts."""
    facts: list[str]


class JurorOut(_Strict):
    name: str     # e.g. "The Accountant"
    persona: str  # one or two sentences that shape how they judge


class JuryPanelOut(_Strict):
    """Jury selection: personas only. Ids are assigned by code."""
    jurors: list[JurorOut]


class LeaningOut(_Strict):
    score: int    # 0 = strongly against the motion, 100 = strongly for
    reason: str

    @field_validator("score")
    @classmethod
    def clamp(cls, v: int) -> int:
        return max(0, min(100, v))


class VoteOut(_Strict):
    decision: Literal["for", "against"]
    reason: str


class JudgmentOut(_Strict):
    """The judge explains a ruling that code already decided by counting votes."""
    decision: str   # one plain sentence for the person, e.g. "Do not quit your job yet."
    reasoning: str
    minority_opinion: str


def json_schema_for(model: type[BaseModel]) -> dict:
    """The response_format block for an OpenAI-compatible API."""
    return {
        "type": "json_schema",
        "json_schema": {
            "name": model.__name__,
            "schema": model.model_json_schema(),
            "strict": True,
        },
    }
