"""The HTTP API.

    POST /v1/questions           get questions that fit a decision
    POST /v1/cases               file a decision; the trial starts at once
    GET  /v1/cases/{id}/events   watch it live (Server-Sent Events)
    GET  /v1/cases/{id}/audio/{seq}/{number}   one spoken sentence
    GET  /v1/admin/verdicts      name, question and verdict of past trials, for the site owner (needs the password)
    GET  /healthz                is the server up?

Settings (environment variables):
    COURT_AGENTS        "real" (default, uses your LLM key) or "fake" (instant and free)
    MAX_RUNNING_TRIALS  how many trials may run at once (default 1; free LLM plans are small)
    TRIALS_PER_VISITOR  trials one visitor may start in 24 hours (default 2; 0 for no limit)
    VERDICTS_DB         file that keeps names, questions and verdicts (default data/verdicts.db)
    ADMIN_PASSWORD      opens the owner's page; without it, that page is switched off
    COURT_VOICES        "on" (default: the judge and lawyers speak) or "off" (captions only)
    WEB_ORIGINS         comma-separated sites allowed to call the API
"""

import asyncio
import json
import logging
import os
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field, StringConstraints

from court.agents.base import CourtAgents
from court.agents.fake import FakeAgents
from court.agents.gateway import LLMGateway
from court.agents.llm import LLMAgents
from court.agents.schemas import IntakeQuestion
from court_api import safety
from court_api.trials import CourtBusy, Trial, TrialService
from court_api.verdict_log import LoggedVerdict, VerdictLog
from court_api.visitors import DailyLimit, visitor_key
from court_api.voice import AUDIO_TYPE, NoVoice, Voice

log = logging.getLogger("court_api")

CHECKS_PER_TRIAL = 10    # safety checks and questions a visitor may ask for, per allowed trial
CHECK_TIMEOUT = 20       # seconds
QUESTIONS_TIMEOUT = 15  # seconds; after this the page uses its own general questions

Motion = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=200)]
FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
Answer = Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]  # may include its question


class Draft(BaseModel):
    motion: Motion


class Questions(BaseModel):
    questions: list[IntakeQuestion]


class NewCase(BaseModel):
    name: FullName
    motion: Motion
    answers: list[Answer] = Field(default=[], max_length=6)


class Verdicts(BaseModel):
    verdicts: list[LoggedVerdict]


class CaseFiled(BaseModel):
    id: str


class PacedFakeAgents(FakeAgents):
    """Fake agents with a short pause per speech, to try the live page without an LLM."""

    async def speak(self, actor, instruction, state) -> str:
        await asyncio.sleep(1)
        return await super().speak(actor, instruction, state)


def choose_agents() -> CourtAgents:
    kind = os.getenv("COURT_AGENTS", "real")
    if kind == "fake":
        return PacedFakeAgents()
    if kind == "real":
        return LLMAgents(LLMGateway.from_env())
    raise ValueError(f"COURT_AGENTS must be 'real' or 'fake', not {kind!r}")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.agents = choose_agents()
    app.state.verdict_log = VerdictLog(os.getenv("VERDICTS_DB", "data/verdicts.db"))
    per_visitor = int(os.getenv("TRIALS_PER_VISITOR", "2"))
    app.state.trial_limit = DailyLimit(per_visitor)
    app.state.check_limit = DailyLimit(per_visitor * CHECKS_PER_TRIAL)
    voice = Voice.from_env()
    app.state.trials = TrialService(
        app.state.agents, int(os.getenv("MAX_RUNNING_TRIALS", "1")), app.state.verdict_log, voice)
    yield
    await app.state.trials.close()
    app.state.verdict_log.close()


app = FastAPI(title="Decision Court API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("WEB_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Last-Event-ID", "Authorization"],
)


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


def visitor(request: Request) -> str:
    return visitor_key(request.client.host if request.client else "")


def refusal(status: int, kind: str, message: str) -> HTTPException:
    """An answer the page shows as it is. `kind` lets it add a link to a helpline."""
    return HTTPException(status, {"kind": kind, "message": message})


def count_check(request: Request) -> None:
    if not request.app.state.check_limit.take(visitor(request)):
        raise refusal(429, "limit", "You have asked the clerk many times today. Please come back tomorrow.")


@app.post("/v1/questions", dependencies=[Depends(count_check)])
async def suggest_questions(draft: Draft, request: Request) -> Questions:
    agents: CourtAgents = request.app.state.agents
    writing = asyncio.create_task(agents.intake_questions(draft.motion))  # at the same time, so nobody waits longer
    try:
        async with asyncio.timeout(QUESTIONS_TIMEOUT):
            await safety.check(agents, draft.motion, [])
            return Questions(questions=await writing)
    except safety.Refused as refused:
        raise refusal(403, refused.category, str(refused)) from None
    except Exception:
        log.exception("Could not write intake questions")
        raise HTTPException(503, "The clerk could not prepare questions.") from None
    finally:
        writing.cancel()


@app.post("/v1/cases", status_code=201, dependencies=[Depends(count_check)])
async def file_case(case: NewCase, request: Request) -> CaseFiled:
    trials: TrialService = request.app.state.trials
    limit: DailyLimit = request.app.state.trial_limit
    who = visitor(request)
    answers = [a for a in case.answers if a]
    busy = refusal(429, "busy", "The court is busy with another trial. Please try again in a few minutes.")

    if trials.busy:
        raise busy
    if not limit.take(who):
        raise refusal(429, "limit", "You have used your trials for today. Please come back tomorrow.")
    try:
        # Checked again here: the answers can change what a question means, and this call can be made without the form.
        async with asyncio.timeout(CHECK_TIMEOUT):
            await safety.check(request.app.state.agents, case.motion, answers)
        trial = trials.start(case.motion, answers, case.name, on_failure=lambda: limit.give_back(who))
    except BaseException as error:
        limit.give_back(who)  # no trial, so it does not count
        if isinstance(error, safety.Refused):
            raise refusal(403, error.category, str(error)) from None
        if isinstance(error, CourtBusy):
            raise busy from None
        if isinstance(error, Exception):
            # Without the check there is no trial.
            log.exception("Could not check a case")
            raise refusal(503, "unavailable", "The court cannot take cases right now. Please try again later.") from None
        raise
    return CaseFiled(id=trial.id)


def owner_only(authorization: Annotated[str, Header()] = "") -> None:
    password = os.getenv("ADMIN_PASSWORD", "")
    if not password:
        raise HTTPException(503, "The owner's page is switched off: ADMIN_PASSWORD is not set.")
    # compare_digest takes the same time for every wrong guess, so timing gives nothing away
    if not secrets.compare_digest(authorization.encode(), f"Bearer {password}".encode()):
        raise HTTPException(401, "Wrong password.")


@app.get("/v1/admin/verdicts", dependencies=[Depends(owner_only)])
async def list_verdicts(request: Request) -> Verdicts:
    return Verdicts(verdicts=request.app.state.verdict_log.newest())


@app.get("/v1/cases/{trial_id}/events")
async def watch(
    trial_id: str,
    request: Request,
    last_event_id: Annotated[int | None, Header(ge=0)] = None,
) -> StreamingResponse:
    """Every event so far, then new ones as they happen.

    After a dropped connection the browser reconnects by itself and sends
    Last-Event-ID, so the viewer misses nothing and sees nothing twice.
    """
    trial: Trial | None = request.app.state.trials.get(trial_id)
    if trial is None:
        raise HTTPException(404, "There is no trial with this id.")
    start = 0 if last_event_id is None else last_event_id + 1
    return StreamingResponse(
        to_sse(trial, start),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@app.get("/v1/cases/{trial_id}/audio/{seq}/{number}")
async def listen(trial_id: str, seq: int, number: int, request: Request) -> Response:
    """Only sentences spoken in a trial can be asked for, so nobody can use the server to read out their own text.

    503 means there will be no sound for a while, 502 that only this sentence failed.
    """
    trial: Trial | None = request.app.state.trials.get(trial_id)
    if trial is None or trial.spoken is None:
        raise HTTPException(404, "There is no audio for this trial.")
    try:
        audio = await trial.spoken.audio(seq, number)
    except KeyError:
        raise HTTPException(404, "There is no such sentence.") from None
    except NoVoice as error:
        raise HTTPException(503 if error.lasting else 502, "No sound right now.") from None
    return Response(audio, media_type=AUDIO_TYPE, headers={"Cache-Control": "no-store"})


async def to_sse(trial: Trial, start: int) -> AsyncIterator[str]:
    async for item in trial.follow(start):
        if item is None:
            yield ": still here\n\n"
        else:
            position, event = item
            yield f"id: {position}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"
    # Tells the page to close; otherwise the browser would reconnect forever.
    yield "event: end\ndata: {}\n\n"
