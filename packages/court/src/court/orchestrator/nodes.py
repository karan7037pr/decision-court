"""Node factories: turn a script Step (plus the agents) into a LangGraph node.

Each factory returns an async function `node(state) -> dict`. The function
remembers its `step` and `agents` (a closure, as in the toy graph), calls the
agents, and returns a PARTIAL update. It never modifies `state`; the reducers
in state.py merge the update in.

Rule: agents supply words and judgements; nodes supply everything code can
know for certain (ids, phases, sequence numbers, vote counts).
"""

import asyncio
from collections import Counter
from typing import Awaitable, Callable

from court.agents.base import CourtAgents
from court.orchestrator.phases import Phase
from court.orchestrator.script import Step
from court.orchestrator.state import (
    Decision,
    LeaningRecord,
    TranscriptEntry,
    TrialState,
    next_seq,
)

Node = Callable[[TrialState], Awaitable[dict]]


# ---------- Fixed nodes (before the script) ----------

def make_intake_node(agents: CourtAgents) -> Node:
    async def intake(state: TrialState) -> dict:
        # The user's raw answers arrive in case_facts; the agent tidies them.
        facts = await agents.intake(state["motion"], state["case_facts"])
        return {"phase": Phase.INTAKE, "case_facts": facts}
    return intake


def make_select_jury_node(agents: CourtAgents) -> Node:
    async def select_jury(state: TrialState) -> dict:
        jurors = await agents.select_jury(state)
        return {"phase": Phase.JURY_SELECTION, "jurors": jurors}
    return select_jury


# ---------- One factory per step kind ----------

def _speak(step: Step, agents: CourtAgents) -> Node:
    async def node(state: TrialState) -> dict:
        text = await agents.speak(step.actor, step.instruction, state)
        entry = TranscriptEntry(
            seq=next_seq(state),
            phase=step.phase,
            speaker=step.actor,
            speaker_id=step.actor,
            text=text,
        )
        return {"phase": step.phase, "transcript": [entry]}
    return node


def _jury_update(step: Step, agents: CourtAgents) -> Node:
    async def node(state: TrialState) -> dict:
        jurors = state["jurors"]
        # Jurors score independently, so ask them all at once.
        results = await asyncio.gather(*(agents.update_leaning(j, state) for j in jurors))
        records = [
            LeaningRecord(juror_id=j["id"], phase=step.phase, score=score, reason=reason)
            for j, (score, reason) in zip(jurors, results)
        ]
        return {
            "phase": step.phase,
            "leanings": {r["juror_id"]: r["score"] for r in records},
            "leaning_history": records,
        }
    return node


def _deliberate(step: Step, agents: CourtAgents) -> Node:
    async def node(state: TrialState) -> dict:
        # Jurors speak IN TURN: each one hears what the earlier ones said this round.
        # We never edit `state`; we build a new view of it for each juror instead.
        new_entries: list[TranscriptEntry] = []
        for juror in state["jurors"]:
            view = {**state, "deliberation": state["deliberation"] + new_entries}
            text = await agents.deliberate(juror, step.instruction, view)
            new_entries.append(TranscriptEntry(
                seq=len(view["deliberation"]) + 1,  # jury room has its own numbering
                phase=step.phase,
                speaker="juror",
                speaker_id=juror["id"],
                text=text,
            ))
        return {"phase": step.phase, "deliberation": new_entries}
    return node


def _vote(step: Step, agents: CourtAgents) -> Node:
    async def node(state: TrialState) -> dict:
        # Secret ballot: everyone votes at once, nobody sees another vote first.
        votes = await asyncio.gather(*(agents.vote(j, state) for j in state["jurors"]))
        return {"phase": step.phase, "votes": list(votes)}
    return node


def count_votes(state: TrialState) -> Decision:
    """The ruling is decided by code, never by the judge agent.

    A tie means the motion has not been made out, so it fails ("against").
    """
    counts = Counter(v["decision"] for v in state["votes"])
    return "for" if counts["for"] > counts["against"] else "against"


def _verdict(step: Step, agents: CourtAgents) -> Node:
    async def node(state: TrialState) -> dict:
        ruling = count_votes(state)
        verdict = await agents.verdict(ruling, state)
        entry = TranscriptEntry(
            seq=next_seq(state),
            phase=step.phase,
            speaker=step.actor,
            speaker_id=step.actor,
            text=verdict["reasoning"],
        )
        # Last node of the trial, so it also closes the case.
        return {"phase": Phase.COMPLETED, "verdict": verdict, "transcript": [entry]}
    return node


FACTORIES: dict[str, Callable[[Step, CourtAgents], Node]] = {
    "speak": _speak,
    "jury_update": _jury_update,
    "deliberate": _deliberate,
    "vote": _vote,
    "verdict": _verdict,
}


def make_node(step: Step, agents: CourtAgents) -> Node:
    """Pick the factory for this step's kind. Called once per step by graph.py."""
    try:
        factory = FACTORIES[step.kind]
    except KeyError:
        raise ValueError(f"Step {step.name!r} has unknown kind {step.kind!r}") from None
    return factory(step, agents)
