"""Remove fact numbers from text before people see it.

Agents cite the case facts by number, like "(fact 2)". That keeps them tied to
the real facts, but it is awkward to listen to. So the numbers stay in the
trial state, where other agents can read them, and are removed from the events.
"""

import re

_LIST = r"\d+(?:\s*(?:,|;|&|-|–|and|or|to)+\s*(?:and\s+)?(?:facts?\s*)?\d+)*"
# "(fact 1)", "[facts 1, 2 and 3]", "(see fact 4)", "(fact 1; fact 3)", with the space before it
_IN_BRACKETS = re.compile(rf"\s*[(\[](?:see\s+|per\s+)?(?:case\s+)?facts?\s*#?{_LIST}[)\]]", re.IGNORECASE)


def without_citations(text: str) -> str:
    return _IN_BRACKETS.sub("", text).strip()
