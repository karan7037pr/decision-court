"""The trial screenplay.

A flat, ordered list of every turn in a v1 trial. It is read ONCE, when
graph.py builds the graph: each Step becomes one node, chained to the next.
Nothing reads this at runtime, so state never needs to know "where in the
script" we are.
"""

from dataclasses import dataclass
from typing import Literal

from court.orchestrator.phases import Phase
from court.orchestrator.state import Speaker

# What kind of node graph.py should build for this step.
# nodes.py has one factory per kind.
StepKind = Literal["speak", "jury_update", "deliberate", "vote", "verdict"]


@dataclass(frozen=True)
class Step:
    name: str  # unique node name in the graph, e.g. "prosecution__prosecutor_1"
    phase: Phase  # the node writes this into state["phase"]
    actor: Speaker  # who acts
    kind: StepKind  # which node factory to use
    instruction: str  # the task given to the agent (real prompts come in Milestone B)


# ---------------------------------------------------------------------------
# One tuple per phase, so the screenplay is easy to read.
# Naming convention: "<phase>__<actor>[_<round>]"
# ---------------------------------------------------------------------------

OPENING_STEPS: tuple[Step, ...] = (
    Step("opening__judge", Phase.OPENING, "judge", "speak",
         "Open the court. State the motion and the rules of the trial."),
    Step("opening__prosecutor", Phase.OPENING, "prosecutor", "speak",
         "Give your opening statement AGAINST the motion."),
    Step("opening__defense", Phase.OPENING, "defense", "speak",
         "Give your opening statement FOR the motion."),
    Step("opening__jurors", Phase.OPENING, "juror", "jury_update",
         "Update your leaning (0-100) after the openings, with a one-line reason."),
)

PROSECUTION_STEPS: tuple[Step, ...] = (
    Step("prosecution__prosecutor_1", Phase.PROSECUTION_CASE, "prosecutor", "speak",
         "Make your strongest argument against the motion."),
    Step("prosecution__defense_1", Phase.PROSECUTION_CASE, "defense", "speak",
         "Rebut the prosecutor's last argument."),
    Step("prosecution__prosecutor_2", Phase.PROSECUTION_CASE, "prosecutor", "speak",
         "Make a NEW argument against the motion. Do not repeat earlier points."),
    Step("prosecution__defense_2", Phase.PROSECUTION_CASE, "defense", "speak",
         "Rebut the prosecutor's last argument."),
    Step("prosecution__jurors", Phase.PROSECUTION_CASE, "juror", "jury_update",
         "Update your leaning after the prosecution's case."),
)

DEFENSE_STEPS: tuple[Step, ...] = (
    Step("defense__defense_1", Phase.DEFENSE_CASE, "defense", "speak",
         "Make your strongest argument for the motion."),
    Step("defense__prosecutor_1", Phase.DEFENSE_CASE, "prosecutor", "speak",
         "Rebut the defense's last argument."),
    Step("defense__defense_2", Phase.DEFENSE_CASE, "defense", "speak",
         "Make a NEW argument for the motion. Do not repeat earlier points."),
    Step("defense__prosecutor_2", Phase.DEFENSE_CASE, "prosecutor", "speak",
         "Rebut the defense's last argument."),
    Step("defense__jurors", Phase.DEFENSE_CASE, "juror", "jury_update",
         "Update your leaning after the defense's case."),
)

CLOSING_STEPS: tuple[Step, ...] = (
    Step("closing__prosecutor", Phase.CLOSING, "prosecutor", "speak",
         "Give your closing statement. Summarise your case; no new arguments."),
    Step("closing__defense", Phase.CLOSING, "defense", "speak",
         "Give your closing statement. Summarise your case; no new arguments."),
    Step("closing__jurors", Phase.CLOSING, "juror", "jury_update",
         "Update your leaning after the closings."),
)

DELIBERATION_STEPS: tuple[Step, ...] = (
    Step("deliberation__jurors_1", Phase.DELIBERATION, "juror", "deliberate",
         "In the jury room, share your view and the argument that moved you most."),
    Step("deliberation__jurors_2", Phase.DELIBERATION, "juror", "deliberate",
         "Respond to the other jurors. Say if anything changed your mind."),
    Step("deliberation__vote", Phase.DELIBERATION, "juror", "vote",
         "Cast your final vote, for or against, with a reason."),
)

VERDICT_STEPS: tuple[Step, ...] = (
    Step("verdict__judge", Phase.VERDICT, "judge", "verdict",
         "Announce the verdict from the votes. Explain it and record any minority opinion."),
)

# The whole trial, in order. graph.py loops over this.
TRIAL_SCRIPT: tuple[Step, ...] = (
    OPENING_STEPS
    + PROSECUTION_STEPS
    + DEFENSE_STEPS
    + CLOSING_STEPS
    + DELIBERATION_STEPS
    + VERDICT_STEPS
)
