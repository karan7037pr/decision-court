"""Run a full trial with real LLM agents and print it live.

Run from packages/court:
    uv run python scratch/real_trial.py
    uv run python scratch/real_trial.py "Should I learn Rust or Go first?" "I know Python" "I want backend jobs"

First argument = the motion; the rest = your answers to intake questions.
Set RECORD=path.json to also save the trial for the web app to replay.
"""

import asyncio
import json
import os
import sys
import textwrap
import time
import uuid
from pathlib import Path

from langgraph.checkpoint.memory import InMemorySaver

from court.agents.gateway import LLMGateway
from court.agents.llm import LLMAgents
from court.orchestrator.graph import build_graph, make_serde
from court.orchestrator.runner import run_trial

DEFAULT_MOTION = "Should I quit my job to start a startup?"
DEFAULT_ANSWERS = [
    "I have about 4 months of savings",
    "I already have 3 customers paying for a pilot",
    "I don't have a co-founder",
    "My old employer said I could come back within a year",
]


def wrap(text: str) -> str:
    return textwrap.fill(text, width=100, initial_indent="      ", subsequent_indent="      ")


async def show(event: dict) -> None:
    kind = event["type"]
    if kind == "phase":
        print(f"\n━━━ {event['phase'].upper().replace('_', ' ')} ━━━")
    elif kind == "turn":
        print(f"\n  #{event['seq']} {event['speaker'].upper()}")
        print(wrap(event["text"]))
    elif kind == "jury_update":
        print("\n  📊 jury: " + ", ".join(f"{k} {v}" for k, v in event["leanings"].items()))
    elif kind == "verdict":
        v = event["verdict"]
        print(f"\n━━━ VERDICT: {v['ruling'].upper()} ━━━")
        for b in event["votes"]:
            print(f"  🗳  {b['juror_id']}: {b['decision']}: {b['reason']}")
        print("\n  Minority opinion:\n" + wrap(v["minority_opinion"]))
        print("\n  🔒 Jury room (now public):")
        for e in event["deliberation"]:
            print(f"\n  {e['speaker_id']}:\n" + wrap(e["text"]))
    elif kind == "error":
        print(f"\n  ❌ {event['message']}")


async def main() -> None:
    motion = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_MOTION
    answers = sys.argv[2:] if len(sys.argv) > 1 else DEFAULT_ANSWERS

    gateway = LLMGateway.from_env()
    graph = build_graph(LLMAgents(gateway), checkpointer=InMemorySaver(serde=make_serde()))

    events: list[dict] = []

    async def show_and_keep(event: dict) -> None:
        events.append(event)
        await show(event)

    print(f"MOTION: {motion}")
    started = time.perf_counter()
    final = await run_trial(graph, f"trial-{uuid.uuid4().hex[:8]}", motion, answers, show_and_keep)

    print("\n━━━ CASE FILE ━━━")
    for i, f in enumerate(final["case_facts"], 1):
        print(f"  {i}. {f}")
    print("\n━━━ JURORS ━━━")
    for j in final["jurors"]:
        print(f"  {j['id']} {j['name']}: {j['persona']}")

    if path := os.environ.get("RECORD"):
        trial = {"motion": motion, "case_facts": final["case_facts"], "events": events}
        Path(path).write_text(json.dumps(trial, ensure_ascii=False, indent=2) + "\n")
        print(f"\nSaved recording to {path}")

    t = gateway.total()
    print(f"\n━━━ STATS ━━━\n  {time.perf_counter() - started:.0f}s, {t.calls} calls, "
          f"{t.input_tokens:,} tokens in / {t.output_tokens:,} out")
    for role, u in gateway.usage.items():
        print(f"    {role:<14} {u.calls:>2} calls  {u.input_tokens:>7,} in  {u.output_tokens:>6,} out")


if __name__ == "__main__":
    asyncio.run(main())
