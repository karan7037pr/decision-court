"""Smoke test: is the LLM key working? Makes ONE short call.

Run from packages/court:
    uv run python scratch/smoke_llm.py

Reads LLM_BASE_URL, LLM_API_KEY and LLM_MODEL from .env.
Never prints the key.
"""

import os
import sys
import time

from dotenv import load_dotenv
from openai import APIStatusError, AuthenticationError, OpenAI

load_dotenv()

base_url = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1")
api_key = os.getenv("LLM_API_KEY", "")
model = os.getenv("LLM_MODEL", "openai/gpt-oss-20b")

if not api_key or api_key.startswith("paste-"):
    sys.exit("No key yet: open packages/court/.env and set LLM_API_KEY.")

client = OpenAI(base_url=base_url, api_key=api_key)

# 1. Which models does this key have access to?
try:
    models = sorted(m.id for m in client.models.list())
except AuthenticationError:
    sys.exit("The provider rejected the key (401). Check LLM_API_KEY in .env.")
print(f"Provider: {base_url}")
print(f"{len(models)} models available, e.g.: {', '.join(models[:8])}")
if model not in models:
    sys.exit(f"\nLLM_MODEL={model!r} is not in that list. Pick one above and set it in .env.")

# 2. One tiny courtroom call
started = time.perf_counter()
try:
    reply = client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": "You are a prosecutor in a debate court. Two sentences, max."},
            {"role": "user", "content": "Motion: Should I quit my job to start a startup? "
                                        "Facts: 4 months of savings; 3 paying pilot customers. "
                                        "Give your opening argument AGAINST the motion."},
        ],
        max_tokens=1000,
    )
except APIStatusError as e:
    sys.exit(f"Call failed: HTTP {e.status_code}: {e.message}")

seconds = time.perf_counter() - started
print(f"\nModel: {model}  ({seconds:.1f}s)")
print(f"Prosecutor: {reply.choices[0].message.content}")
if reply.usage:
    print(f"Tokens: {reply.usage.prompt_tokens} in / {reply.usage.completion_tokens} out")
