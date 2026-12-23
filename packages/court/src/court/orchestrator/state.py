"""Trial state: everything the graph needs to continue a trial after a crash.

Rules:
- Only plain, serialisable data (the checkpointer saves this after every node).
- Nodes never mutate state. They return a partial dict; reducers merge it in.
"""

import operator
from typing import Annotated, Literal, TypedDict

from court.orchestrator.phases import Phase


# ---------- Reducers ----------

def merge_dicts(old: dict, new: dict) -> dict:
    """Merge a partial update into a dict field. Keys in `new` win.

    Works whether jurors report together (one node, asyncio.gather) or
    separately (one parallel node per juror via LangGraph's Send API).
    """
    return {**old, **new}


# ---------- Supporting types ----------

Speaker = Literal["clerk", "judge", "prosecutor", "defense", "juror"]
Decision = Literal["for", "against"]


class TranscriptEntry(TypedDict):
    seq: int           # turn number, 1, 2, 3... never resets
    phase: Phase
    speaker: Speaker
    speaker_id: str    # e.g. "prosecutor", or "juror-2" for a specific juror
    text: str


class Juror(TypedDict):
    id: str            # e.g. "juror-1"
    name: str          # e.g. "The CFO"
    persona: str       # short description that shapes how they judge


class LeaningRecord(TypedDict):
    juror_id: str
    phase: Phase       # the phase after which this leaning was recorded
    score: int         # 0 = strongly against, 100 = strongly for
    reason: str


class Vote(TypedDict):
    juror_id: str
    decision: Decision
    reason: str


class Verdict(TypedDict):
    ruling: str
    decision: str      # the outcome as one plain sentence, shown on the gavel screen
    reasoning: str
    minority_opinion: str


# ---------- The state ----------

class TrialState(TypedDict):
    # Set once
    trial_id: str
    motion: str
    case_facts: list[str]   # the user's answers to intake questions; every agent can read these
    jurors: list[Juror]

    # Where we are (set by each node to its own phase)
    phase: Phase

    # Public record, seen by everyone (append-only)
    transcript: Annotated[list[TranscriptEntry], operator.add]

    # Jury room: jurors' deliberation, hidden from lawyers and judge (append-only)
    deliberation: Annotated[list[TranscriptEntry], operator.add]

    # Jury mood
    leanings: Annotated[dict[str, int], merge_dicts]               # juror_id -> latest score
    leaning_history: Annotated[list[LeaningRecord], operator.add]  # feeds the mood meter

    # Outcome
    votes: Annotated[list[Vote], operator.add]
    verdict: Verdict | None


# ---------- Helpers ----------

def new_trial_state(
    trial_id: str, motion: str, intake_answers: list[str] | None = None
) -> TrialState:
    """A fresh trial, before intake has run.

    `intake_answers` are the user's raw answers; the intake node tidies them
    into case facts.
    """
    return TrialState(
        trial_id=trial_id,
        motion=motion,
        case_facts=list(intake_answers or []),
        jurors=[],
        phase=Phase.FILED,
        transcript=[],
        deliberation=[],
        leanings={},
        leaning_history=[],
        votes=[],
        verdict=None,
    )


def next_seq(state: TrialState) -> int:
    """Next turn number, derived from the transcript (one source of truth)."""
    return len(state["transcript"]) + 1
