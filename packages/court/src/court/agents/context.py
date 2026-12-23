"""ContextBuilder: what each agent is allowed to read before it acts.

An LLM only knows what is in its prompt. This module builds that briefing
from the trial state, ONE role at a time, following the visibility rules:

    Data                      Judge     Prosecutor  Defense   Juror
    motion + case facts       yes       yes         yes       yes
    public record             yes       yes         yes       yes
    juror persona             no        no          no        own only
    leanings (mood meter)     no        no          no        own history only
    jury room (deliberation)  no        no          no        yes
    votes                     yes*      no          no        no (secret ballot)
    * only once voting is over, to write the verdict

If something is not in the briefing, the agent cannot use it, however it is
prompted. That is what stops lawyers reading the jury room.

All user-supplied text is wrapped in tags and has < and > escaped, so it is
always DATA inside a tag and can never close a tag and pose as instructions.
The system prompts (B3) tell the model to treat tag contents as data.

Pure functions: state in, text out. No LLM, no network.
"""

from html import escape
from typing import Literal

from court.orchestrator.state import Juror, TrialState

Role = Literal["safety", "interviewer", "intake", "jury_selector", "judge", "prosecutor", "defense", "juror"]


# ---------- Small building blocks ----------

def _safe(text: str) -> str:
    """Escape < > & so user text cannot open or close our tags."""
    return escape(text, quote=False)


def _tag(name: str, body: str) -> str:
    return f"<{name}>\n{body}\n</{name}>"


def _motion(state: TrialState) -> str:
    return _tag("motion", _safe(state["motion"]))


def _case_facts(state: TrialState) -> str:
    facts = state["case_facts"]
    body = "\n".join(f"{i}. {_safe(f)}" for i, f in enumerate(facts, 1)) or "(none given)"
    return _tag("case_facts", body)


def _public_record(state: TrialState) -> str:
    lines = [
        f"#{e['seq']} [{e['phase']}] {e['speaker']}: {_safe(e['text'])}"
        for e in state["transcript"]
    ]
    return _tag("public_record", "\n".join(lines) or "(nothing said yet)")


def _juror_names(state: TrialState) -> dict[str, str]:
    return {j["id"]: j["name"] for j in state["jurors"]}


def _you(juror: Juror) -> str:
    return _tag("you", f"{_safe(juror['name'])} ({juror['id']}): {_safe(juror['persona'])}")


def _own_leanings(state: TrialState, juror: Juror) -> str:
    mine = [r for r in state["leaning_history"] if r["juror_id"] == juror["id"]]
    lines = [f"after {r['phase']}: {r['score']} ({_safe(r['reason'])})" for r in mine]
    return _tag("your_leanings", "\n".join(lines) or "(no leaning recorded yet)")


def _jury_room(state: TrialState) -> str:
    names = _juror_names(state)
    lines = [
        f"{names.get(e['speaker_id'], e['speaker_id'])}: {_safe(e['text'])}"
        for e in state["deliberation"]
    ]
    return _tag("jury_room", "\n".join(lines))


def _ballots(state: TrialState) -> str:
    names = _juror_names(state)
    lines = [
        f"{names.get(v['juror_id'], v['juror_id'])}: {v['decision']} ({_safe(v['reason'])})"
        for v in state["votes"]
    ]
    return _tag("ballots", "\n".join(lines))


# ---------- One briefing per role ----------

def context_for(role: Role, state: TrialState, juror: Juror | None = None) -> str:
    """The briefing for one agent. `juror` is required for role="juror"."""
    if role == "interviewer":
        parts = [_motion(state)]  # nothing else exists yet

    elif role in ("safety", "intake"):
        # Before the trial: case_facts still holds the user's RAW answers.
        answers = "\n".join(f"- {_safe(a)}" for a in state["case_facts"]) or "(no answers)"
        parts = [_motion(state), _tag("user_answers", answers)]

    elif role == "jury_selector":
        parts = [_motion(state), _case_facts(state)]

    elif role in ("prosecutor", "defense"):
        # Lawyers: the open court only. No jurors' minds, no jury room, no votes.
        parts = [_motion(state), _case_facts(state), _public_record(state)]

    elif role == "judge":
        parts = [_motion(state), _case_facts(state), _public_record(state)]
        if state["votes"]:
            parts.append(_ballots(state))  # only to explain the verdict

    elif role == "juror":
        if juror is None:
            raise ValueError("role='juror' needs the juror")
        parts = [
            _you(juror),
            _motion(state),
            _case_facts(state),
            _public_record(state),
            _own_leanings(state, juror),
        ]
        if state["deliberation"]:
            parts.append(_jury_room(state))
        # Never: other jurors' leanings or anyone's vote.

    else:
        raise ValueError(f"Unknown role: {role!r}")

    return "\n\n".join(parts)
