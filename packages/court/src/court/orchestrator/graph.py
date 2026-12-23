"""Build the trial graph from the script.

    START -> intake -> select_jury -> <every step in TRIAL_SCRIPT, in order> -> END

The graph is built once (at worker startup) and reused for every trial.
Each trial is kept apart by its thread_id in the checkpointer.

Print the diagram:
    uv run python -m court.orchestrator.graph
"""

from collections.abc import Sequence

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from court.agents.base import CourtAgents
from court.orchestrator.nodes import make_intake_node, make_node, make_select_jury_node
from court.orchestrator.phases import Phase
from court.orchestrator.script import TRIAL_SCRIPT, Step
from court.orchestrator.state import TrialState

# Every node run counts as one LangGraph "step". The default limit is 25 and a
# v1 trial already has 23 nodes, so set a limit with plenty of room for v2.
RECURSION_LIMIT = 100


def make_serde() -> JsonPlusSerializer:
    """Serializer for checkpointers, allowing our own types in saved state.

    Checkpoints are loaded back into Python objects. For safety, LangGraph only
    rebuilds types on an allowlist, so we list ours (just Phase for now).
    Use it as: InMemorySaver(serde=make_serde()) / PostgresSaver(conn, serde=make_serde())
    """
    return JsonPlusSerializer(allowed_msgpack_modules=[Phase])


def build_graph(
    agents: CourtAgents,
    checkpointer: BaseCheckpointSaver | None = None,
    script: Sequence[Step] = TRIAL_SCRIPT,
) -> CompiledStateGraph:
    """Turn the script into a compiled LangGraph.

    agents:       FakeAgents in tests, ClaudeAgents in production.
    checkpointer: saves state after every node, so a crashed trial can resume.
                  None = no saving (fine for quick tests).
    script:       defaults to the real trial; tests can pass a short one.
    """
    names = [step.name for step in script]
    if len(names) != len(set(names)):
        raise ValueError("Script step names must be unique")

    builder = StateGraph(TrialState)

    # Fixed opening: before the script starts
    builder.add_node("intake", make_intake_node(agents))
    builder.add_node("select_jury", make_select_jury_node(agents))
    builder.add_edge(START, "intake")
    builder.add_edge("intake", "select_jury")

    # One node per script step, each chained to the one before it
    previous = "select_jury"
    for step in script:
        builder.add_node(step.name, make_node(step, agents))
        builder.add_edge(previous, step.name)
        previous = step.name
    builder.add_edge(previous, END)

    return builder.compile(checkpointer=checkpointer)


if __name__ == "__main__":
    from court.agents.fake import FakeAgents

    print(build_graph(FakeAgents()).get_graph().draw_mermaid())
