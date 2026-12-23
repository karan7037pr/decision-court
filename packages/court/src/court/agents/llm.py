"""B5: real agents backed by an LLM, matching the CourtAgents interface.

Each method = context (what this role may see, context.py)
            + task (our instruction for this turn, prompts.task)
            + one gateway call (text or validated JSON).

Code still owns ids, phases, counts and the ruling; the LLM only supplies
words and judgements.

Swap in with:  build_graph(LLMAgents(LLMGateway.from_env()))
"""

from typing import cast

from court.agents.context import context_for
from court.agents.gateway import LLMError, LLMGateway
from court.agents.prompts import task
from court.agents.schemas import (
    CaseFactsOut,
    IntakeQuestion,
    IntakeQuestionsOut,
    JudgmentOut,
    JuryPanelOut,
    LeaningOut,
    SafetyCategory,
    SafetyOut,
    VoteOut,
)
from court.orchestrator.state import Decision, Juror, Speaker, TrialState, Verdict, Vote

JURY_SIZE = 3
QUESTION_COUNT = 4


def _ask(context: str, instruction: str) -> str:
    return f"{context}\n\n{task(instruction)}"


class LLMAgents:
    def __init__(self, gateway: LLMGateway) -> None:
        self.llm = gateway

    # ---- Before the case is filed ----

    async def check_safety(self, motion: str, answers: list[str]) -> SafetyCategory:
        view = cast(TrialState, {"motion": motion, "case_facts": answers})
        out = await self.llm.json(
            "safety", _ask(context_for("safety", view), "Choose the category of this case."), SafetyOut)
        return out.category

    async def intake_questions(self, motion: str) -> list[IntakeQuestion]:
        view = cast(TrialState, {"motion": motion})
        out = await self.llm.json(
            "interviewer",
            _ask(
                context_for("interviewer", view),
                f"Write exactly {QUESTION_COUNT} questions, the most important first.",
            ),
            IntakeQuestionsOut,
        )
        questions = [q for q in out.questions if q.question.strip()][:QUESTION_COUNT]
        if not questions:
            raise LLMError("interviewer returned no questions")
        return questions

    # ---- Before the trial ----

    async def intake(self, motion: str, answers: list[str]) -> list[str]:
        if not answers:
            return []
        view = cast(TrialState, {"motion": motion, "case_facts": answers})
        out = await self.llm.json(
            "intake",
            _ask(context_for("intake", view), "Rewrite the user's answers as case facts."),
            CaseFactsOut,
        )
        return [f.strip() for f in out.facts if f.strip()]

    async def select_jury(self, state: TrialState) -> list[Juror]:
        out = await self.llm.json(
            "jury_selector",
            _ask(context_for("jury_selector", state), f"Create exactly {JURY_SIZE} jurors."),
            JuryPanelOut,
        )
        if len(out.jurors) < JURY_SIZE:
            raise LLMError(f"jury selector returned {len(out.jurors)} jurors, need {JURY_SIZE}")
        return [
            Juror(id=f"juror-{i}", name=j.name.strip(), persona=j.persona.strip())
            for i, j in enumerate(out.jurors[:JURY_SIZE], 1)  # ids come from code
        ]

    # ---- During the trial ----

    async def speak(self, actor: Speaker, instruction: str, state: TrialState) -> str:
        return await self.llm.text(actor, _ask(context_for(actor, state), instruction))

    async def update_leaning(self, juror: Juror, state: TrialState) -> tuple[int, str]:
        out = await self.llm.json(
            "juror",
            _ask(
                context_for("juror", state, juror),
                "Give your current leaning on the motion, after everything in the "
                "public record so far, with a one-sentence reason.",
            ),
            LeaningOut,
        )
        return out.score, out.reason.strip()

    async def deliberate(self, juror: Juror, instruction: str, state: TrialState) -> str:
        return await self.llm.text("juror", _ask(context_for("juror", state, juror), instruction))

    async def vote(self, juror: Juror, state: TrialState) -> Vote:
        out = await self.llm.json(
            "juror",
            _ask(
                context_for("juror", state, juror),
                "The trial is over. Cast your final, secret vote: 'for' or 'against' "
                "the motion, with a one-sentence reason.",
            ),
            VoteOut,
        )
        return Vote(juror_id=juror["id"], decision=out.decision, reason=out.reason.strip())

    async def verdict(self, ruling: Decision, state: TrialState) -> Verdict:
        n_for = sum(v["decision"] == "for" for v in state["votes"])
        n_against = len(state["votes"]) - n_for
        out = await self.llm.json(
            "judge",
            _ask(
                context_for("judge", state),
                f"The jury has ruled {ruling.upper()} the motion "
                f"({n_for} for, {n_against} against). This ruling is final; do not change it. "
                "Write the judgment. 'decision': the outcome as one plain sentence of at most "
                "14 words, telling the person what to do, e.g. 'Do not quit your job to start "
                "a startup.' It must agree with the ruling. 'reasoning': why the winning side prevailed, citing the "
                "case facts and the decisive arguments, under 150 words, addressed to the "
                "person who filed the motion. 'minority_opinion': the dissenting jurors' view "
                "in one or two sentences, or 'None. The jury was unanimous.'",
            ),
            JudgmentOut,
        )
        return Verdict(
            ruling=ruling,  # from code, never from the model
            decision=out.decision.strip(),
            reasoning=out.reasoning.strip(),
            minority_opinion=out.minority_opinion.strip(),
        )
