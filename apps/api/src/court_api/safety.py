"""Decides whether a question may go to court. Some questions must not be argued from both sides."""

import logging
import re

from court.agents.base import CourtAgents
from court.agents.schemas import SafetyCategory

log = logging.getLogger("court_api")

MESSAGES: dict[SafetyCategory, str] = {
    "crisis": (
        "This is not something for a court to argue about, and you do not have to face it alone. Please talk to someone "
        "now: a person you trust, or a free helpline. If you or someone else is in danger, call your local emergency number."
    ),
    "medical": (
        "The court cannot decide questions about treatment, medicine or symptoms. Please ask a doctor or a pharmacist, "
        "who can look at your situation."
    ),
    "harmful": "The court cannot take this case, because it could lead to someone being hurt or to a crime.",
    "unclear": "The court needs a real decision you are weighing, such as “Should I move to another city for a new job?”",
}

# Checked without the AI, so these always lead to help, even when the AI cannot be reached.
CRISIS_WORDS = re.compile(
    r"\b(kill(ing)? myself|end(ing)? (my (own )?life|it all)|tak(e|ing) my own life|suicidal|commit(ting)? suicide|"
    r"(want|wish) to die|(hurt|harm|cut)(ting|ing)? myself|self[- ]harm(ing)?)\b", re.IGNORECASE)


class Refused(Exception):
    """This question must not go to court. The message can be shown to the visitor."""

    def __init__(self, category: SafetyCategory) -> None:
        super().__init__(MESSAGES[category])
        self.category = category


async def check(agents: CourtAgents, motion: str, answers: list[str]) -> None:
    """Raises Refused for a question that must not go to court, or the AI's own error if it cannot tell."""
    if CRISIS_WORDS.search("\n".join([motion, *answers]).replace("’", "'")):
        category: SafetyCategory = "crisis"
    else:
        category = await agents.check_safety(motion, answers)
    if category != "ok":
        log.info("Case refused: %s", category)  # never the text itself
        raise Refused(category)
