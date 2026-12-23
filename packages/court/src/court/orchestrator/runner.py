"""Run a trial: start or resume the graph, and turn its updates into UI events.

The runner is the boundary between the trial and the outside world. It knows
nothing about Redis or HTTP: it calls `emit(event)` and the caller decides
where events go (Redis Stream in production, a list in tests, print in a demo).

Events are the contract with the frontend. Each is a small JSON-safe dict:

    {"type": "phase",       "phase": "opening"}
    {"type": "case_facts",  "facts": ["The user has 4 months of savings.", ...]}
    {"type": "jury",        "jurors": [{"id": "juror-1", "name": ..., "persona": ...}, ...]}
    {"type": "turn",        "seq": 3, "phase": ..., "speaker": ..., "speaker_id": ..., "text": ...}
    {"type": "jury_update", "phase": ..., "leanings": {"juror-1": 40, ...}}
    {"type": "verdict",     "verdict": {...}, "votes": [...], "deliberation": [...]}
    {"type": "error",       "message": ...}

Fact numbers such as "(fact 2)" are removed from all spoken text (see citations.py).

The jury room (deliberation, votes) stays private during the trial and is
revealed only with the verdict.

Demo:
    uv run python -m court.orchestrator.runner
"""

from collections.abc import Awaitable, Callable
from typing import Any

from langgraph.graph.state import CompiledStateGraph

from court.orchestrator.citations import without_citations
from court.orchestrator.graph import RECURSION_LIMIT
from court.orchestrator.phases import Phase
from court.orchestrator.state import TranscriptEntry, TrialState, new_trial_state

Event = dict[str, Any]
Emit = Callable[[Event], Awaitable[None]]


def trial_config(trial_id: str) -> dict:
    """LangGraph config for one trial. thread_id keeps trials apart in the checkpointer."""
    return {"configurable": {"thread_id": trial_id}, "recursion_limit": RECURSION_LIMIT}


def _spoken(entry: TranscriptEntry) -> dict:
    """One speech as viewers see it."""
    return {**entry, "phase": str(entry["phase"]), "text": without_citations(entry["text"])}


def to_events(update: dict, current_phase: str | None) -> list[Event]:
    """Turn ONE node's update into UI events. Pure function: no I/O, easy to test.

    `current_phase` is the phase before this update, so we only announce changes.
    """
    events: list[Event] = []

    phase = update.get("phase")
    if phase is not None and phase != current_phase:
        events.append({"type": "phase", "phase": str(phase)})

    if update.get("case_facts"):
        events.append({"type": "case_facts", "facts": list(update["case_facts"])})

    if update.get("jurors"):
        events.append({"type": "jury", "jurors": [dict(j) for j in update["jurors"]]})

    for entry in update.get("transcript", []):
        events.append({"type": "turn", **_spoken(entry)})

    if "leanings" in update:
        events.append({
            "type": "jury_update",
            "phase": str(phase),
            "leanings": dict(update["leanings"]),
        })

    # "deliberation" and "votes" are deliberately NOT emitted here: jury room is private.
    # "verdict" is emitted once, by run_trial, after the graph finishes.
    return events


def verdict_event(state: TrialState) -> Event:
    """The final reveal: verdict plus the now-public jury room."""
    return {
        "type": "verdict",
        "verdict": {key: without_citations(text) for key, text in state["verdict"].items()},
        "votes": [{**v, "reason": without_citations(v["reason"])} for v in state["votes"]],
        "deliberation": [_spoken(e) for e in state["deliberation"]],
    }


async def run_trial(
    graph: CompiledStateGraph,
    trial_id: str,
    motion: str,
    intake_answers: list[str],
    emit: Emit,
) -> TrialState:
    """Start a trial, or resume it from its last checkpoint. Returns the final state.

    Safe to call again after a crash with the same trial_id: finished turns are
    not repeated. The turn that was running when it crashed runs again.
    The graph must have been built with a checkpointer for resuming to work.
    """
    if graph.checkpointer is None:
        raise ValueError(
            "run_trial needs a graph built with a checkpointer, e.g. "
            "build_graph(agents, checkpointer=InMemorySaver(serde=make_serde()))"
        )
    config = trial_config(trial_id)
    snapshot = await graph.aget_state(config)

    if snapshot.values and not snapshot.next:
        return snapshot.values                      # already finished: nothing to do

    if snapshot.next:
        start = None                                # None = continue from the checkpoint
        current_phase = str(snapshot.values["phase"])
    else:
        start = new_trial_state(trial_id, motion, intake_answers)
        current_phase = None

    try:
        async for chunk in graph.astream(start, config, stream_mode="updates"):
            # chunk = {node_name: update}; one node per chunk in our straight-line graph
            for update in chunk.values():
                for event in to_events(update, current_phase):
                    await emit(event)
                if update.get("phase") is not None:
                    current_phase = str(update["phase"])
    except Exception as exc:
        # Tell the viewer, then let the caller (worker) decide: retry later or mark failed.
        await emit({"type": "error", "message": f"{type(exc).__name__}: {exc}"})
        raise

    final = (await graph.aget_state(config)).values
    if final.get("verdict"):
        await emit(verdict_event(final))
    return final


if __name__ == "__main__":
    import asyncio

    from langgraph.checkpoint.memory import InMemorySaver

    from court.agents.fake import FakeAgents
    from court.orchestrator.graph import build_graph, make_serde

    async def print_event(event: Event) -> None:
        if event["type"] == "turn":
            print(f"  #{event['seq']:>2} {event['speaker']:<10} {event['text']}")
        elif event["type"] == "phase":
            print(f"\n== {event['phase'].upper()} ==")
        else:
            print(f"  {event}")

    async def demo() -> None:
        graph = build_graph(FakeAgents(), checkpointer=InMemorySaver(serde=make_serde()))
        await run_trial(
            graph,
            trial_id="demo-1",
            motion="Should I quit my job to start a startup?",
            intake_answers=["Has 4 months of savings", "Has 3 paying pilot customers"],
            emit=print_event,
        )

    asyncio.run(demo())
