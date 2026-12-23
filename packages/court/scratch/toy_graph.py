"""LangGraph toy: a mini debate.  START -> pro -> con -> judge -> END

Run from packages/court:
    uv run python scratch/toy_graph.py

Part 1 builds the graph by hand.
Part 2 builds the same graph from a list (the "Option 3" pattern graph.py will use).
"""

import operator
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph


# ---------- State ----------

class DebateState(TypedDict):
    topic: str
    transcript: Annotated[list[str], operator.add]  # reducer: new lines are ADDED
    winner: str                                     # no reducer: new value REPLACES


# ---------- Part 1: nodes written by hand ----------

def pro(state: DebateState) -> dict:
    # Read from state, return ONLY what changes. Never modify `state` itself.
    return {"transcript": [f"PRO: {state['topic']} is great"]}


def con(state: DebateState) -> dict:
    return {"transcript": [f"CON: {state['topic']} is terrible, and I have a longer line"]}


def judge(state: DebateState) -> dict:
    # Toy rule: the longest line wins.
    longest = max(state["transcript"], key=len)
    return {"winner": longest.split(":")[0].lower()}


def build_by_hand():
    builder = StateGraph(DebateState)
    builder.add_node("pro", pro)
    builder.add_node("con", con)
    builder.add_node("judge", judge)

    builder.add_edge(START, "pro")
    builder.add_edge("pro", "con")
    builder.add_edge("con", "judge")
    builder.add_edge("judge", END)

    return builder.compile()


# ---------- Part 2: the same graph, generated from a list ----------

SCRIPT = [
    ("pro", "is great"),
    ("con", "is terrible, and I have a longer line"),
]


def make_speaker(side: str, text: str):
    """Node factory: returns a NEW node function that remembers `side` and `text`.

    This is a closure. Each call creates a separate function with its own
    `side` and `text`, so one factory can make any number of different nodes.
    """
    def node(state: DebateState) -> dict:
        return {"transcript": [f"{side.upper()}: {state['topic']} {text}"]}
    return node


def build_from_script():
    builder = StateGraph(DebateState)

    prev = START
    for side, text in SCRIPT:
        builder.add_node(side, make_speaker(side, text))
        builder.add_edge(prev, side)
        prev = side

    builder.add_node("judge", judge)
    builder.add_edge(prev, "judge")
    builder.add_edge("judge", END)

    return builder.compile()


# ---------- Run it ----------

if __name__ == "__main__":
    start = {"topic": "pineapple pizza", "transcript": []}

    graph = build_by_hand()

    print("=== 1. invoke: run to the end, get the final state ===")
    print(graph.invoke(start))

    print("\n=== 2. stream: one update per node, as it happens ===")
    for update in graph.stream(start, stream_mode="updates"):
        print(update)

    print("\n=== 3. diagram (paste into https://mermaid.live) ===")
    print(graph.get_graph().draw_mermaid())

    print("=== 4. same graph built from a list: same result? ===")
    generated = build_from_script()
    print(generated.invoke(start) == graph.invoke(start))
