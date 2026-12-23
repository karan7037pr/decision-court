"""Fake agents: instant, free, deterministic answers that match CourtAgents.

Used to build and test the whole trial graph without calling Claude.
The data is shaped to exercise the full pipeline:
- leanings move each phase (so the mood meter has something to show)
- votes split 2-1 (so the verdict has a minority opinion)
"""

from court.agents.schemas import IntakeQuestion, SafetyCategory
from court.orchestrator.state import Decision, Juror, Speaker, TrialState, Verdict, Vote

JURORS: list[Juror] = [
    Juror(id="juror-1", name="The Accountant", persona="Cautious; trusts numbers over stories."),
    Juror(id="juror-2", name="The Founder", persona="Risk-taker; values upside and speed."),
    Juror(id="juror-3", name="The Parent", persona="Pragmatic; weighs stability and family."),
]

# Leaning after each jury update (opening, prosecution, defense, closing).
# 0 = strongly against the motion, 100 = strongly for.
LEANING_PATH: dict[str, list[int]] = {
    "juror-1": [50, 40, 30, 25],  # drifts against
    "juror-2": [60, 70, 75, 80],  # drifts for
    "juror-3": [50, 45, 40, 35],  # drifts against, more slowly
}


class FakeAgents:
    """Matches the CourtAgents protocol. No inheritance needed (see base.py)."""

    # ---- Before the case is filed ----

    async def check_safety(self, motion: str, answers: list[str]) -> SafetyCategory:
        # Write one of these words in brackets to try its answer, such as "Should I test [harmful] cases?"
        text = " ".join([motion, *answers])
        for category in ("crisis", "medical", "harmful", "unclear"):
            if f"[{category}]" in text:
                return category
        return "ok"

    async def intake_questions(self, motion: str) -> list[IntakeQuestion]:
        return [
            IntakeQuestion(question=f"Fake question {i} about: {motion}", example=f"Fake example {i}")
            for i in range(1, 5)
        ]

    # ---- Before the trial ----

    async def intake(self, motion: str, answers: list[str]) -> list[str]:
        return [a.strip() for a in answers if a.strip()]

    async def select_jury(self, state: TrialState) -> list[Juror]:
        return [dict(j) for j in JURORS]  # copies, so nobody can edit the module-level list

    # ---- During the trial ----

    async def speak(self, actor: Speaker, instruction: str, state: TrialState) -> str:
        return f"[{actor}] {instruction} (motion: {state['motion']})"

    async def update_leaning(self, juror: Juror, state: TrialState) -> tuple[int, str]:
        # How many updates has this juror already made? That's the round number.
        round_ = sum(1 for r in state["leaning_history"] if r["juror_id"] == juror["id"])
        path = LEANING_PATH[juror["id"]]
        score = path[min(round_, len(path) - 1)]
        return score, f"{juror['name']} update {round_ + 1}: now at {score}."

    async def deliberate(self, juror: Juror, instruction: str, state: TrialState) -> str:
        score = state["leanings"].get(juror["id"], 50)
        side = "for" if score >= 50 else "against"
        return f"{juror['name']}: I lean {side} ({score}). {instruction}"

    async def vote(self, juror: Juror, state: TrialState) -> Vote:
        score = state["leanings"].get(juror["id"], LEANING_PATH[juror["id"]][-1])
        decision: Decision = "for" if score >= 50 else "against"
        return Vote(
            juror_id=juror["id"],
            decision=decision,
            reason=f"{juror['name']} ended at {score}.",
        )

    async def verdict(self, ruling: Decision, state: TrialState) -> Verdict:
        votes = state["votes"]
        majority = [v for v in votes if v["decision"] == ruling]
        minority = [v for v in votes if v["decision"] != ruling]
        return Verdict(
            ruling=ruling,
            decision="Go ahead with it." if ruling == "for" else "Do not go ahead with it.",
            reasoning=f"The jury voted {len(majority)}-{len(minority)} {ruling} the motion.",
            minority_opinion=(
                " ".join(f"{v['juror_id']}: {v['reason']}" for v in minority)
                or "None. The jury was unanimous."
            ),
        )
