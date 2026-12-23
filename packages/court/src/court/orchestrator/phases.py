from enum import StrEnum


class Phase(StrEnum):
    """Every phase a trial can be in. A trial is always in exactly one."""

    # Main path, in order
    FILED = "filed"
    INTAKE = "intake"
    JURY_SELECTION = "jury_selection"
    OPENING = "opening"
    PROSECUTION_CASE = "prosecution_case"
    DEFENSE_CASE = "defense_case"
    CLOSING = "closing"
    DELIBERATION = "deliberation"
    VERDICT = "verdict"
    COMPLETED = "completed"

    # Early endings
    CANCELLED = "cancelled"
    FAILED = "failed"
    BUDGET_EXHAUSTED = "budget_exhausted"
