"""The agent interface: everything the trial graph can ask an agent to do.

Nodes only ever talk to this interface. FakeAgents (canned answers, for
tests) and ClaudeAgents (Milestone B, real LLM calls) both match it, so
swapping one for the other changes no node or graph code.

All methods are async because real agents make network calls.
"""

from typing import Protocol

from court.agents.schemas import IntakeQuestion, SafetyCategory
from court.orchestrator.state import Decision, Juror, Speaker, TrialState, Verdict, Vote


class CourtAgents(Protocol):
    # ---- Before the case is filed (called by the API, not the graph) ----

    async def check_safety(self, motion: str, answers: list[str]) -> SafetyCategory:
        """Whether this may be argued in court at all. Anything but "ok" must not become a trial."""
        ...

    async def intake_questions(self, motion: str) -> list[IntakeQuestion]:
        """What to ask the person, so both lawyers have real facts about THIS decision."""
        ...

    # ---- Before the trial (fixed nodes) ----

    async def intake(self, motion: str, answers: list[str]) -> list[str]:
        """Turn the user's intake answers into clean, one-line case facts."""
        ...

    async def select_jury(self, state: TrialState) -> list[Juror]:
        """Pick jurors whose personas suit this motion."""
        ...

    # ---- During the trial (one method per step kind in script.py) ----

    async def speak(self, actor: Speaker, instruction: str, state: TrialState) -> str:
        """kind="speak": one statement in open court."""
        ...

    async def update_leaning(self, juror: Juror, state: TrialState) -> tuple[int, str]:
        """kind="jury_update": the juror's current leaning, 0 (against) to 100 (for), and why."""
        ...

    async def deliberate(self, juror: Juror, instruction: str, state: TrialState) -> str:
        """kind="deliberate": what the juror says in the jury room."""
        ...

    async def vote(self, juror: Juror, state: TrialState) -> Vote:
        """kind="vote": the juror's final vote."""
        ...

    async def verdict(self, ruling: Decision, state: TrialState) -> Verdict:
        """kind="verdict": explain a ruling the NODE already decided by counting votes.

        The judge only writes the reasoning; it cannot overrule the jury.
        """
        ...
