"""Running trials, kept in memory.

This is the simple version: one process, no database. Trials are lost when the
server restarts. In production, Redis Streams replaces `Trial.events` and a
separate worker replaces the background task; the API routes stay the same.
"""

import asyncio
import logging
import uuid
from collections.abc import AsyncIterator

from langgraph.checkpoint.memory import InMemorySaver

from court.agents.base import CourtAgents
from court.agents.gateway import OutOfRequests
from court.orchestrator.graph import build_graph, make_serde
from court.orchestrator.runner import Event, run_trial
from court_api.case_log import CaseLog

log = logging.getLogger("court_api")

ATTEMPTS = 3            # a failed trial resumes from its last finished turn
RETRY_SECONDS = 5
KEEP_FINISHED = 50      # old trials are forgotten, so memory cannot grow forever
HEARTBEAT_SECONDS = 15  # stops proxies from closing a quiet connection

FAILED = {
    "type": "error",
    "message": "The court had to stop this trial. The AI service may be busy; please try again in a few minutes.",
}

OUT_OF_REQUESTS = {
    "type": "error",
    "message": "The court has used up its free AI allowance for today, so this trial could not finish. Please try again tomorrow.",
}


class CourtBusy(Exception):
    """Too many trials are running already."""


class Trial:
    """One trial's events. Any number of viewers can follow it, from any point."""

    def __init__(self, trial_id: str, motion: str) -> None:
        self.id = trial_id
        self.events: list[Event] = [{"type": "filed", "motion": motion}]
        self.finished = False
        self._changed = asyncio.Condition()

    async def add(self, event: Event) -> None:
        async with self._changed:
            self.events.append(event)
            self._changed.notify_all()

    async def finish(self) -> None:
        async with self._changed:
            self.finished = True
            self._changed.notify_all()

    async def follow(self, start: int = 0) -> AsyncIterator[tuple[int, Event] | None]:
        """Yield (position, event) from `start`, then wait for new ones until the trial ends.

        Yields None as a heartbeat when nothing has happened for a while.
        """
        position = start
        while True:
            while position < len(self.events):
                yield position, self.events[position]
                position += 1
            if self.finished:
                return
            try:
                async with asyncio.timeout(HEARTBEAT_SECONDS), self._changed:
                    await self._changed.wait_for(lambda: position < len(self.events) or self.finished)
            except TimeoutError:
                yield None


class TrialService:
    def __init__(self, agents: CourtAgents, max_running: int, case_log: CaseLog) -> None:
        self._checkpoints = InMemorySaver(serde=make_serde())
        self._graph = build_graph(agents, checkpointer=self._checkpoints)
        self._max_running = max_running
        self._case_log = case_log
        self._trials: dict[str, Trial] = {}
        self._tasks: set[asyncio.Task] = set()

    def get(self, trial_id: str) -> Trial | None:
        return self._trials.get(trial_id)

    def start(self, motion: str, answers: list[str], name: str) -> Trial:
        """Start a trial in the background and return at once.

        `name` is only for the case log; the agents never see it.
        """
        if len(self._tasks) >= self._max_running:
            raise CourtBusy
        self._forget_old()
        trial = Trial(uuid.uuid4().hex, motion)
        self._case_log.filed(trial.id, name, motion)
        self._trials[trial.id] = trial
        task = asyncio.create_task(self._run(trial, motion, answers))
        self._tasks.add(task)  # keep a reference, or Python may drop the task halfway
        task.add_done_callback(self._tasks.discard)
        return trial

    async def close(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    async def _run(self, trial: Trial, motion: str, answers: list[str]) -> None:
        async def emit(event: Event) -> None:
            # The runner's error text is for us (it is logged below), not for visitors.
            if event["type"] != "error":
                await trial.add(event)

        try:
            for attempt in range(1, ATTEMPTS + 1):
                try:
                    await run_trial(self._graph, trial.id, motion, answers, emit)
                    return
                except OutOfRequests:
                    log.warning("Trial %s stopped: no AI requests left today", trial.id)
                    await trial.add(OUT_OF_REQUESTS)
                    return
                except Exception:
                    log.exception("Trial %s failed (attempt %d of %d)", trial.id, attempt, ATTEMPTS)
                    if attempt < ATTEMPTS:
                        await asyncio.sleep(RETRY_SECONDS * attempt)
            await trial.add(FAILED)
        finally:
            self._log_outcome(trial)
            await trial.finish()
            await self._checkpoints.adelete_thread(trial.id)

    def _log_outcome(self, trial: Trial) -> None:
        last = trial.events[-1]
        if last["type"] == "verdict":
            self._case_log.finished(trial.id, last["verdict"]["ruling"], last["verdict"]["decision"])
        else:
            self._case_log.stopped(trial.id)

    def _forget_old(self) -> None:
        finished = [t.id for t in self._trials.values() if t.finished]
        for trial_id in finished[: max(0, len(finished) - KEEP_FINISHED)]:
            del self._trials[trial_id]
