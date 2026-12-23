"""B4: the LLM gateway, the ONLY module that talks to an LLM provider.

Works with any OpenAI-compatible API (Groq, OpenRouter, Ollama, ...),
chosen by config in .env:

    LLM_BASE_URL=https://api.groq.com/openai/v1
    LLM_API_KEY=...
    LLM_MODEL_JUDGE=openai/gpt-oss-120b      # optional per-role overrides
    LLM_EFFORT_JUROR=low                     # optional; "none" to omit

Responsibilities:
- pick the model, reasoning effort and token limit for each role
- strict JSON output, validated with Pydantic, one retry with the error
- retry empty replies, short rate limits (429) and server errors
- when a model's daily limit is used up, carry on with a backup model
- cap how many calls run at once (free tiers limit requests per minute)
- count tokens per role, so we can see what a trial costs
"""

import asyncio
import logging
import os
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import TypeVar

from dotenv import find_dotenv, load_dotenv
from openai import APIConnectionError, AsyncOpenAI, InternalServerError, RateLimitError
from openai.types.chat import ChatCompletion
from pydantic import BaseModel, ValidationError

from court.agents.context import Role
from court.agents.prompts import SYSTEM_PROMPTS
from court.agents.schemas import json_schema_for

log = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

BIG = "openai/gpt-oss-120b"    # reasoning: judge and lawyers
SMALL = "openai/gpt-oss-20b"   # fast: jurors and utility agents
GUARD = "openai/gpt-oss-safeguard-20b"  # made for safety checks

# Tried in this order when a role's own model has used up its daily limit.
# Free tiers count per model, so each backup adds a full extra allowance.
BACKUP_MODELS = ["qwen/qwen3.8-27b", BIG, SMALL]

ATTEMPTS = 6            # per call, for errors that go away by themselves
LONGEST_WAIT = 60       # seconds; a rate limit longer than this is a daily limit


@dataclass(frozen=True)
class RoleConfig:
    model: str
    effort: str | None   # "low" / "medium" / "high", or None to not send it
    max_tokens: int      # includes hidden reasoning tokens, so be generous
    patient: bool = True # False: at any rate limit, use a backup model instead of waiting


DEFAULT_ROLES: dict[str, RoleConfig] = {
    "safety":        RoleConfig(GUARD, "low", 1000, patient=False),  # a visitor is waiting
    "interviewer":   RoleConfig(SMALL, "low", 1500),
    "intake":        RoleConfig(SMALL, "low", 1500),
    "jury_selector": RoleConfig(SMALL, "low", 2000),
    "judge":         RoleConfig(BIG, "medium", 3000),
    "prosecutor":    RoleConfig(BIG, "medium", 3000),
    "defense":       RoleConfig(BIG, "medium", 3000),
    "juror":         RoleConfig(SMALL, "low", 1500),
}


class LLMError(RuntimeError):
    """The model failed to give a usable answer after retries."""


class OutOfRequests(LLMError):
    """Every model has used up its daily limit. Trying again soon will not help."""


@dataclass
class Usage:
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass
class LLMGateway:
    client: AsyncOpenAI
    roles: dict[str, RoleConfig]
    backups: list[str] = field(default_factory=lambda: list(BACKUP_MODELS))
    max_concurrent: int = 3
    usage: dict[str, Usage] = field(default_factory=lambda: defaultdict(Usage))

    def __post_init__(self) -> None:
        self._limit = asyncio.Semaphore(self.max_concurrent)
        self._resting: dict[str, float] = {}  # model -> when it may be used again

    # ---------- Setup ----------

    @classmethod
    def from_env(cls) -> "LLMGateway":
        load_dotenv(find_dotenv(usecwd=True))
        api_key = os.getenv("LLM_API_KEY", "")
        if not api_key or api_key.startswith("paste-"):
            raise LLMError("LLM_API_KEY is not set (see .env.example)")
        client = AsyncOpenAI(
            base_url=os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1"),
            api_key=api_key,
            timeout=60,
            max_retries=0,  # we retry in _create, because daily limits need another model
        )
        roles = {}
        for role, default in DEFAULT_ROLES.items():
            key = role.upper()
            effort = os.getenv(f"LLM_EFFORT_{key}", default.effort or "none")
            roles[role] = RoleConfig(
                model=os.getenv(f"LLM_MODEL_{key}", default.model),
                effort=None if effort == "none" else effort,
                max_tokens=int(os.getenv(f"LLM_MAX_TOKENS_{key}", default.max_tokens)),
                patient=default.patient,
            )
        backups = os.getenv("LLM_BACKUP_MODELS")
        if backups is None:
            return cls(client=client, roles=roles)
        return cls(client=client, roles=roles, backups=[m.strip() for m in backups.split(",") if m.strip()])

    # ---------- Public API ----------

    async def text(self, role: Role, user: str) -> str:
        """A plain-text reply: speeches and jury-room talk."""
        messages = self._messages(role, user)
        for _ in range(2):
            content = await self._call(role, messages)
            if content.strip():
                return content.strip()
        raise LLMError(f"{role}: empty reply twice")

    async def json(self, role: Role, user: str, schema: type[T]) -> T:
        """A reply that must match `schema`. One retry, showing the model its error."""
        messages = self._messages(role, user)
        error = ""
        for _ in range(2):
            content = await self._call(role, messages, json_schema_for(schema))
            try:
                return schema.model_validate_json(content)
            except ValidationError as e:
                error = str(e)
                messages = messages + [
                    {"role": "assistant", "content": content},
                    {"role": "user", "content": f"That reply was not valid: {error}\n"
                                                "Reply again with valid JSON only."},
                ]
        raise LLMError(f"{role}: invalid JSON twice. Last error: {error[:300]}")

    def total(self) -> Usage:
        t = Usage()
        for u in self.usage.values():
            t.calls += u.calls
            t.input_tokens += u.input_tokens
            t.output_tokens += u.output_tokens
        return t

    # ---------- Internals ----------

    def _messages(self, role: Role, user: str) -> list[dict]:
        return [
            {"role": "system", "content": SYSTEM_PROMPTS[role]},
            {"role": "user", "content": user},
        ]

    async def _call(self, role: Role, messages: list[dict], response_format: dict | None = None) -> str:
        cfg = self.roles[role]
        kwargs: dict = {"messages": messages, "max_tokens": cfg.max_tokens}
        if cfg.effort:
            kwargs["reasoning_effort"] = cfg.effort
        if response_format:
            kwargs["response_format"] = response_format

        resp = await self._create(cfg.model, kwargs, cfg.patient)

        u = self.usage[role]
        u.calls += 1
        if resp.usage:
            u.input_tokens += resp.usage.prompt_tokens
            u.output_tokens += resp.usage.completion_tokens

        msg = resp.choices[0].message
        if getattr(msg, "refusal", None):
            raise LLMError(f"{role}: the model refused: {msg.refusal}")
        return msg.content or ""

    async def _create(self, preferred: str, kwargs: dict, patient: bool) -> ChatCompletion:
        """One completion. Waits out short limits; switches model on daily ones."""
        failures = 0
        skipped: set[str] = set()  # for this call only
        while True:
            model = self._available_model(preferred, skipped)
            try:
                async with self._limit:
                    return await self.client.chat.completions.create(model=model, **kwargs)
            except RateLimitError as e:
                wait = _retry_after(e)
                if wait > LONGEST_WAIT:
                    self._resting[model] = time.monotonic() + wait
                    log.warning("%s has used up its daily limit, resting it for %d s", model, wait)
                    continue
                if not patient:
                    skipped.add(model)
                    continue
                error: Exception = e
            except (APIConnectionError, InternalServerError) as e:
                wait, error = 2**failures, e
            failures += 1
            if failures == ATTEMPTS:
                raise error
            await asyncio.sleep(wait)

    def _available_model(self, preferred: str, skipped: set[str]) -> str:
        now = time.monotonic()
        for model in [preferred, *self.backups]:
            if model not in skipped and self._resting.get(model, 0) <= now:
                return model
        raise OutOfRequests("every model has used up its limit")


def _retry_after(error: RateLimitError) -> float:
    """Seconds the provider asks us to wait."""
    try:
        return max(1.0, float(error.response.headers.get("retry-after", 5)))
    except ValueError:
        return 5.0
