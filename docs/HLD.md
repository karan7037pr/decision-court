# Decision Court — High-Level Design (HLD)

> This is the original plan, and it goes further than what is built. Witnesses, sign-in, exhibits, Postgres, Redis and
> evals, for example, are not in the app. The [main README](../README.md) describes what is.

| | |
|---|---|
| **Status** | Draft v0.1 |
| **Last updated** | 2026-12-23 |
| **Scope** | v1 (public beta) in detail; v2/v3 designed for, not built |

---

## 1. Overview

**Decision Court** is a public web app where a user submits a decision ("Should we migrate from MongoDB to Postgres?") and a team of AI agents holds a **courtroom trial** about it: two opposing lawyers argue, expert witnesses testify, objections strike unsupported claims, a jury of personas deliberates, and a judge delivers a reasoned, cited verdict. The user watches the trial live and can be called as a witness mid-trial.

### 1.1 Goals
- G1. Run a complete, coherent trial end-to-end in **under 4 minutes**.
- G2. Stream every agent turn to the browser **live** (first event < 3 s after start).
- G3. Every claim in the final judgment is **grounded** in an exhibit or testimony.
- G4. Keep cost **bounded and predictable** per trial and per day.
- G5. Be **safe to open to the public**: abuse limits, screening, privacy controls.
- G6. Be **observable and evaluable**: every LLM call traced; quality measured by evals in CI.

### 1.2 Non-goals
- Real legal, medical or financial advice (explicit disclaimer).
- Multi-user live trials (several humans in one courtroom) — v3+.
- Fine-tuning or self-hosted models.
- Mobile native apps (responsive web only).

---

## 2. Requirements

### 2.1 Functional
| ID | Requirement | Version |
|---|---|---|
| F1 | Sign in (email / Google) | v1 |
| F2 | File a case: question + optional context text | v1 |
| F3 | Intake screening rewrites the question into a neutral *motion* and may ask up to 2 clarifying questions | v1 |
| F4 | Run a trial through fixed phases (see §6) with live streaming | v1 |
| F5 | Jury of 3 personas with per-phase leaning (mood meter) and final vote | v1 (3) → v2 (3–7, custom) |
| F6 | Judge writes the verdict + judgment with minority opinion | v1 |
| F7 | Case history, replay, shareable (unlisted) verdict page | v1 |
| F8 | Objections with sustained/overruled rulings; struck statements hidden from jury | v2 |
| F9 | Expert witnesses created on demand, with web search | v2 |
| F10 | User called as a witness (human-in-the-loop pause) | v2 |
| F11 | Evidence uploads (PDF/TXT/MD) retrieved via RAG | v3 |
| F12 | Fact verifier pass on the judgment | v3 |
| F13 | Appeals: re-run with new evidence | v3 |
| F14 | Paid plan (Razorpay/Stripe) | v3 |

### 2.2 Non-functional
| Attribute | Target |
|---|---|
| Trial latency (p95) | ≤ 4 min end-to-end; first event ≤ 3 s |
| Availability | 99.5 % monthly (beta) |
| Cost per trial | ≤ $0.30 hard cap (configurable) |
| Concurrency | 50 simultaneous trials (v1), horizontally scalable workers |
| Durability | No trial lost on worker crash — resumable from last checkpoint |
| Security | OWASP Top 10, tenant isolation, secrets in env/secret manager |
| Privacy | User can delete cases & uploads; uploads purged after 30 days |
| Accessibility | WCAG 2.1 AA for core flows |

---

## 3. Capacity & cost estimates

**Assumptions (beta):** 1,000 MAU, 3 trials/user/week → ~13k trials/month, peak ~30 concurrent.

**LLM calls per trial (v2 full roster):** ~50–70.

| Bucket | Calls | Avg in / out tokens | Model tier |
|---|---|---|---|
| Judge + 2 lawyers | ~15 | 6k / 700 | Reasoning tier |
| Witnesses | ~6 | 4k / 500 | Reasoning tier (needs web search) |
| Jurors + objection checks + intake + summaries | ~40 | 3k / 250 | Fast tier (Haiku) |

**Cost per trial (list prices, before prompt caching):**

| Reasoning tier choice | Reasoning calls | Haiku calls | **Total** |
|---|---|---|---|
| `claude-sonnet-5-5` ($2 / $10 per MTok) | ≈ $0.27 | ≈ $0.02 | **≈ $0.29** |
| `claude-opus-5-5` ($4 / $20 per MTok) | ≈ $0.54 | ≈ $0.02 | **≈ $0.56** |

Prompt caching (stable system prompts + append-only transcript) should cut input cost by roughly half; measure with `usage.cache_read_input_tokens`. Monthly at 13k trials ≈ **$2k–4k** before caching → free-tier quotas and the global spend cap (§11) are mandatory.

**Storage:** ~50 KB transcript/events per trial → ~650 MB/month; trivially fits Neon/Supabase.

---

## 4. System architecture

```mermaid
flowchart LR
    U[Browser<br/>Next.js app] -->|HTTPS REST| API
    U -->|SSE stream| API
    U -->|Auth| CLERK[Clerk]

    subgraph Railway
      API[API service<br/>FastAPI]
      W[Trial worker(s)<br/>Python asyncio orchestrator]
    end

    API -->|enqueue job| R[(Upstash Redis<br/>queue + streams + rate limits)]
    W -->|consume job| R
    W -->|XADD events| R
    API -->|XREAD events| R

    API --> PG[(Neon Postgres<br/>+ pgvector)]
    W --> PG
    W -->|uploads v3| S3[(Cloudflare R2)]

    W -->|Messages API| CLAUDE[Claude API<br/>Sonnet / Opus / Haiku]
    W -->|traces| LF[Langfuse]
    API --> SENTRY[Sentry]
    W --> SENTRY
    U --> PH[PostHog]
```

### 4.1 Components

| Component | Tech | Responsibility | Scales by |
|---|---|---|---|
| **Web app** | Next.js 15 (App Router), TypeScript, Tailwind, shadcn/ui, Framer Motion | Case filing, courtroom view, mood meter, replay, share pages (SSR + OG images) | Vercel edge/CDN |
| **API service** | FastAPI, Pydantic, SQLAlchemy | Auth verification, CRUD, quotas, enqueue trials, SSE fan-out, witness answers | Stateless replicas |
| **Trial worker** | Python asyncio + ARQ | Runs the **court orchestrator** (state machine), calls agents, writes checkpoints, emits events | Add replicas; N trials per replica via semaphore |
| **Postgres + pgvector** | Neon | System of record: cases, transcript, votes, exhibits + embeddings, LLM call log | Vertical; read replica later |
| **Redis** | Upstash | Job queue, **Redis Streams** per trial for events, rate-limit counters, page cache | Managed |
| **Object storage** | Cloudflare R2 | Uploaded exhibits (v3) | Managed |
| **LLM provider** | Claude API (Anthropic Python SDK) | All agent reasoning; server-side web search for witnesses | Rate-limit tiers |
| **Auth** | Clerk | Sign-in, sessions, bot protection; API verifies JWT | Managed |
| **Observability** | Langfuse, Sentry, PostHog | LLM traces & cost, errors, product analytics | Managed |

### 4.2 Why API and worker are separate
Trials run for minutes and make dozens of LLM calls. Keeping them off the request path means API latency stays low, workers can be scaled/restarted independently, and a deploy of the API never kills an in-flight trial.

---

## 5. Agent architecture

### 5.1 Roster

| Agent | Type | Instances / trial | Default model | Output contract | Version |
|---|---|---|---|---|---|
| Intake clerk | Utility | 1 | Haiku 5.5 | `Motion{title, neutral_question, context, safety_verdict, clarifying_questions[]}` | v1 |
| Jury selector | Utility | 1 | Haiku 5.5 | `Persona[]` | v1 (fixed presets) → v2 (generated) |
| Judge | Character | 1 | Reasoning tier | Phase announcements, rulings, `Judgment` | v1 |
| Prosecutor | Character | 1 | Reasoning tier | `Statement{text, exhibit_refs[], private_note}` | v1 |
| Defense | Character | 1 | Reasoning tier | `Statement{...}` | v1 |
| Juror | Character | 3 (v1) / 3–7 | Haiku 5.5 | `Leaning{score 0–100, reason}`, `Vote{verdict, reason}` | v1 |
| Expert witness | Character | 0–4 | Sonnet 5.5 + `web_search` | `Testimony{text, sources[{url, quote}]}` | v2 |
| Objection checker | Utility | 1 per statement | Haiku 5.5 | `Objection{object: bool, ground, reason}` | v2 |
| Record summarizer | Utility | as needed | Haiku 5.5 | Compressed record | v3 |
| Fact verifier | Utility | 1 | Haiku 5.5 | `ClaimCheck[]{claim, verdict, evidence_ref}` | v3 |

"Reasoning tier" = `claude-sonnet-5-5` or `claude-opus-5-5` — see open decision D1 (§15). Every agent's model is **config, not code** (`agents.yaml`), so it can be swapped per agent without a deploy.

### 5.2 Agent anatomy
Each agent is a small class with the same interface:

```python
class Agent(Protocol):
    role: Role
    model: str
    def build_context(self, state: TrialState) -> list[Message]: ...   # applies visibility rules
    async def act(self, state: TrialState, instruction: str) -> AgentOutput: ...  # one LLM call, structured output
```

- **Structured outputs** (`output_config.format` with a JSON schema / Pydantic model) for every agent — no free-text parsing. Forced `tool_choice` is not supported on current Opus/Sonnet, so structured outputs are the contract mechanism.
- **System prompts are static per role** (persona and rules), placed first → prompt-cache friendly.
- Every call goes through one `LLMGateway` (see §9) — never directly to the SDK.

### 5.3 Memory & visibility model
The defining multi-agent property: **each agent's context is built from what it is allowed to see.**

| Data | Judge | Prosecutor | Defense | Witness | Jurors |
|---|---|---|---|---|---|
| Public record (non-struck) | ✅ | ✅ | ✅ | Own questions only | ✅ |
| Struck statements | ✅ (marked) | ✅ (marked) | ✅ (marked) | ❌ | ❌ |
| Prosecutor private notes | ❌ | ✅ | ❌ | ❌ | ❌ |
| Defense private notes | ❌ | ❌ | ✅ | ❌ | ❌ |
| Juror private reasoning | ❌ | ❌ | ❌ | ❌ | Own only |
| Deliberation room | ❌ | ❌ | ❌ | ❌ | ✅ |
| Exhibits | ✅ | ✅ | ✅ | ✅ | Referenced excerpts only |

Implemented in `ContextBuilder.for_agent(agent, state)` — a pure function, **unit-tested** per row of this table.

---

## 6. Trial lifecycle (orchestration)

**Principle:** *code controls the flow, the LLM supplies the reasoning.* Phases and turn order are a deterministic state machine; LLMs decide only what is said within a turn (and, in v2, whether to object / which witness to call).

```mermaid
stateDiagram-v2
    [*] --> FILED
    FILED --> INTAKE
    INTAKE --> NEEDS_CLARIFICATION: missing context
    NEEDS_CLARIFICATION --> INTAKE: user answers
    INTAKE --> REJECTED: unsafe / out of scope
    INTAKE --> JURY_SELECTION
    JURY_SELECTION --> OPENING
    OPENING --> PROSECUTION_CASE
    PROSECUTION_CASE --> DEFENSE_CASE
    DEFENSE_CASE --> CLOSING
    CLOSING --> DELIBERATION
    DELIBERATION --> VERDICT
    VERDICT --> COMPLETED
    COMPLETED --> [*]

    PROSECUTION_CASE --> AWAITING_USER: court calls user (v2)
    DEFENSE_CASE --> AWAITING_USER
    AWAITING_USER --> PROSECUTION_CASE
    AWAITING_USER --> DEFENSE_CASE

    note right of DELIBERATION: any state → FAILED (unrecoverable)\nany state → CANCELLED (user)\nany state → BUDGET_EXHAUSTED → VERDICT (graceful)
```

### 6.1 Phase script (v1)
| Phase | Turns |
|---|---|
| Intake | Clerk → motion (+ ≤2 clarifying questions) |
| Jury selection | Selector → 3 personas; each juror records **initial leaning** |
| Opening | Judge announces → Prosecutor → Defense |
| Prosecution case | Prosecutor argument ×2 rounds, Defense rebuttal after each |
| Defense case | Defense argument ×2 rounds, Prosecutor rebuttal after each |
| *(after each phase)* | All jurors update leaning **in parallel** (`asyncio.gather`) |
| Closing | Prosecutor → Defense |
| Deliberation | 2 rounds: each juror sees others' last statements in the deliberation room → final votes |
| Verdict | Judge reads votes + record → `Judgment{ruling, conditions[], reasoning, minority_opinion, citations[]}` |

**v2 insertions:** after every statement → objection check → (if objecting) judge ruling → strike or keep. Lawyers may emit `call_witness{domain, questions}` → witness agent spawned → cross-examination by opposing counsel (1 round).

### 6.2 Orchestrator loop (sketch)
```python
async def run_trial(trial_id):
    state = await repo.load_or_init(trial_id)          # resume from checkpoint
    while state.phase not in TERMINAL:
        if await control.cancel_requested(trial_id): ...
        step = PHASE_SCRIPT[state.phase].next_step(state)
        output = await step.agent.act(state, step.instruction)   # via LLMGateway
        state = reducer(state, output)                  # pure function
        await repo.checkpoint(state)                    # Postgres txn: transcript row + state
        await events.publish(trial_id, output.to_event())  # Redis Stream
```

- **Reducer is pure** → the whole trial can be replayed deterministically from stored outputs (great for debugging and evals).
- **Checkpoint after every turn** → a crashed worker's job is retried by ARQ and resumes at the last committed turn (idempotent by `(trial_id, turn_seq)` unique key).

---

## 7. Real-time streaming design

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API (FastAPI)
    participant R as Redis
    participant W as Worker
    participant C as Claude API

    B->>A: POST /cases {question}
    A->>A: auth, quota check, create case
    A->>R: enqueue run_trial(case_id)
    A-->>B: 201 {case_id}
    B->>A: GET /cases/{id}/events (SSE, Last-Event-ID)
    W->>R: dequeue job
    loop each turn
        W->>C: messages.stream(...)
        C-->>W: tokens
        W->>R: XADD trial:{id} token/turn events
        A->>R: XREAD trial:{id} from last id
        A-->>B: SSE event
    end
    W->>R: XADD verdict + done
    A-->>B: SSE done
```

- **Redis Streams (not pub/sub):** events are persisted with IDs, so a browser that reconnects sends `Last-Event-ID` and **misses nothing**; late joiners and replays read from `0`. Streams are trimmed (`MAXLEN ~ 5000`) and expired 24 h after completion; Postgres `events` table is the permanent copy.
- **SSE over WebSockets:** traffic is server→client only (user input like witness answers goes over normal POST), SSE auto-reconnects, works through proxies and on Vercel/Railway without sticky sessions.
- **Token streaming:** speaking turns stream tokens (`turn.delta` events) for the "live courtroom" feel; structured utility calls (jurors, objections) emit only their final event.

### 7.1 Event schema
```json
{
  "id": "1734950400000-0",
  "trial_id": "c_01J...",
  "seq": 42,
  "type": "turn.started | turn.delta | turn.completed | objection.raised | objection.ruled | juror.leaning | phase.changed | court.awaiting_user | verdict | cost.updated | trial.failed | trial.done",
  "phase": "DEFENSE_CASE",
  "speaker": {"role": "defense", "display": "Defense Counsel"},
  "payload": { },
  "ts": "2026-12-23T10:00:00Z"
}
```

---

## 8. Data model

```mermaid
erDiagram
    USERS ||--o{ CASES : files
    CASES ||--o{ AGENTS : has
    CASES ||--o{ TRANSCRIPT_ENTRIES : records
    CASES ||--o{ EXHIBITS : holds
    CASES ||--o{ JUROR_LEANINGS : tracks
    CASES ||--o| VERDICTS : ends_with
    CASES ||--o{ LLM_CALLS : costs
    CASES ||--o{ EVENTS : emits
    TRANSCRIPT_ENTRIES ||--o| OBJECTIONS : may_have

    USERS {
        uuid id PK
        text clerk_id UK
        text plan
        int trials_today
        timestamptz created_at
    }
    CASES {
        uuid id PK
        uuid user_id FK
        text question
        jsonb motion
        text phase
        text status
        jsonb state_checkpoint
        numeric cost_usd
        numeric budget_usd
        text share_slug UK
        bool is_public
        timestamptz created_at
    }
    AGENTS {
        uuid id PK
        uuid case_id FK
        text role
        jsonb persona
        text model
        jsonb private_memory
    }
    TRANSCRIPT_ENTRIES {
        uuid id PK
        uuid case_id FK
        int seq
        text phase
        uuid agent_id FK
        text text
        uuid_array exhibit_refs
        bool struck
        timestamptz created_at
    }
    OBJECTIONS {
        uuid id PK
        uuid entry_id FK
        uuid raised_by FK
        text ground
        text reason
        text ruling
    }
    EXHIBITS {
        uuid id PK
        uuid case_id FK
        text label
        text kind
        text url
        text quote
        text storage_key
        vector embedding
    }
    JUROR_LEANINGS {
        uuid id PK
        uuid case_id FK
        uuid agent_id FK
        text phase
        int score
        text reason
    }
    VERDICTS {
        uuid id PK
        uuid case_id FK
        jsonb votes
        text ruling
        text judgment_md
        text minority_opinion
        jsonb citations
    }
    LLM_CALLS {
        uuid id PK
        uuid case_id FK
        uuid agent_id FK
        text model
        int input_tokens
        int cached_tokens
        int output_tokens
        numeric cost_usd
        int latency_ms
        text stop_reason
    }
    EVENTS {
        bigint id PK
        uuid case_id FK
        int seq
        text type
        jsonb payload
        timestamptz ts
    }
```

**Key constraints / indexes**
- `UNIQUE (case_id, seq)` on `transcript_entries` and `events` → idempotent writes on retry.
- `INDEX cases(user_id, created_at DESC)` for history.
- `ivfflat`/`hnsw` index on `exhibits.embedding` (v3).
- Row-level ownership enforced in the repository layer (`WHERE user_id = :current_user`) + tested.

---

## 9. LLM gateway

Single module every agent calls through. Responsibilities:

| Concern | Design |
|---|---|
| Model routing | Per-agent model from `agents.yaml` |
| Structured output | `output_config.format` with Pydantic-derived JSON schema; validated on return |
| Streaming | `messages.stream(...)` for speaking turns; final message for utility calls |
| Prompt caching | Static system prompt + persona first; transcript appended (append-only → cache hits); verify `cache_read_input_tokens > 0` |
| Effort | `output_config.effort`: `low` for jurors/objections, `medium` for lawyers, `high` for judgment |
| Refusals | Check `stop_reason == "refusal"` before reading content; server-side `fallbacks` on Sonnet/Opus; if still refused → judge announces "the court declines to hear this" and trial ends gracefully |
| Retries | SDK built-in retries (429/5xx); per-turn timeout 60 s; 1 regeneration on schema-invalid output |
| Budget | Pre-call estimate vs remaining budget; post-call actual cost → `llm_calls` + `cost.updated` event |
| Tracing | Langfuse span per call: trial, agent, phase, tokens, cost, latency |
| Prompt-injection defence | Exhibits / web content wrapped as quoted data blocks; system prompt states they are evidence, never instructions |

---

## 10. API design (v1)

All endpoints require a Clerk JWT except share pages.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/cases` | File a case `{question, context?, jury_preset?}` → `{case_id}`; enforces quota |
| `GET` | `/v1/cases` | List my cases (paginated) |
| `GET` | `/v1/cases/{id}` | Case + current phase + verdict (if done) |
| `GET` | `/v1/cases/{id}/events` | **SSE** stream; honours `Last-Event-ID` |
| `GET` | `/v1/cases/{id}/transcript` | Full transcript (for replay/export) |
| `POST` | `/v1/cases/{id}/clarifications` | Answer intake clarifying questions |
| `POST` | `/v1/cases/{id}/testimony` | Answer when the court calls the user (v2) |
| `POST` | `/v1/cases/{id}/cancel` | Cancel a running trial |
| `POST` | `/v1/cases/{id}/share` | Create/rotate unlisted share slug |
| `DELETE` | `/v1/cases/{id}` | Delete case + exhibits (hard delete after 7-day grace) |
| `POST` | `/v1/cases/{id}/exhibits` | Upload evidence (v3) |
| `GET` | `/v1/share/{slug}` | Public read-only verdict (no auth) |
| `GET` | `/healthz`, `/readyz` | Liveness / readiness |

Errors follow RFC 7807 (`application/problem+json`).

---

## 11. Safety, security & abuse prevention

| Risk | Control |
|---|---|
| Harmful cases (self-harm, violence, targeting real private people, illegal acts) | Intake clerk `safety_verdict` → reject with resources; model refusals handled gracefully; categories logged |
| Users treating verdicts as professional advice | Persistent disclaimer on courtroom + verdict + share card |
| Prompt injection via evidence / web pages | Data-only wrapping, never execute instructions from exhibits; witnesses' web search restricted (`blocked_domains`), results quoted not obeyed |
| Cost abuse | Clerk bot protection; per-user quota (free: 3 trials/day); per-IP rate limit on API (Redis token bucket); per-trial budget cap; **global daily spend cap → kill switch** (new trials rejected with friendly message) |
| Data leakage between users | Ownership checks in repository layer + integration tests; share pages expose only verdict + transcript, never private memory |
| Public share abuse | Unlisted by default; `noindex` unless user opts into gallery; report button → hidden pending review |
| Secrets | Env vars via Railway/Vercel secret store; never in client bundle; API key only in worker |
| Uploads (v3) | Type + size limits (10 MB, PDF/TXT/MD), virus scan via ClamAV container, signed URLs, 30-day purge |
| Compliance | Privacy policy, ToS, cookie notice (analytics opt-in), data deletion endpoint |

---

## 12. Reliability & failure handling

| Failure | Behaviour |
|---|---|
| Worker crash mid-trial | ARQ retries job → orchestrator resumes from last checkpoint (idempotent `seq`) |
| LLM 429 / 5xx | SDK retries with backoff; after N failures → `trial.failed` with "court adjourned — retry" button that resumes |
| Schema-invalid output | One regeneration with validation error appended; then fallback minimal turn ("Counsel yields the floor") |
| Agent turn > 60 s | Timeout → same as above |
| Budget exhausted | `BUDGET_EXHAUSTED` → skip to verdict with what exists; judge notes the shortened trial |
| User disconnects | Trial continues; reconnect resumes via `Last-Event-ID` |
| Redis outage | Worker buffers events in Postgres `events`; SSE falls back to polling `/transcript` |
| Stuck trial | Watchdog cron marks trials with no event for 5 min as failed + alerts |

---

## 13. Observability & evaluation

**Dashboards:** trials started/completed/failed, p50/p95 duration, cost per trial, cache hit rate, refusal rate, quota rejections (Langfuse + PostHog).

**Alerts:** daily spend > 80 % of cap, failure rate > 5 % over 15 min, p95 duration > 6 min.

**Eval suite (runs in CI on prompt/model changes, nightly on main):**

| Eval | Method | Pass bar |
|---|---|---|
| Sanity verdicts | 20 obvious cases ("store passwords in plain text?") | 100 % correct |
| Verdict stability | Same case × 5 runs | ≥ 80 % same ruling |
| Side-swap bias | Swap which model/prompt argues which side | Verdict flip rate tracked; target < 10 % model-driven flips |
| Grounding | % judgment claims with valid citation (v3 verifier) | ≥ 90 % |
| Objection precision (v2) | 50 hand-labelled statements | ≥ 85 % agreement |
| Format | All structured outputs validate | 100 % |
| Cost / latency | Per eval run | Within NFR targets |

Eval fixtures live in `evals/` and use **recorded transcripts** where possible to keep CI cost low.

---

## 14. Deployment

```mermaid
flowchart TB
    GH[GitHub repo<br/>monorepo] -->|PR| CI[GitHub Actions<br/>lint · typecheck · tests · evals-lite]
    CI -->|main| VERCEL[Vercel<br/>web: prod + preview per PR]
    CI -->|main| RAIL[Railway<br/>api + worker services]
    CI -->|migrations| NEON[(Neon Postgres<br/>branch per PR)]
    RAIL --- UPSTASH[(Upstash Redis)]
```

| Environment | Web | API / Worker | DB |
|---|---|---|---|
| Local | `next dev` | Docker Compose (api, worker, postgres+pgvector, redis) | Local container |
| Preview (per PR) | Vercel preview | Railway PR environment | Neon branch |
| Production | Vercel prod | Railway prod (api ×2, worker ×2) | Neon main |

- **Migrations:** Alembic, run as a release step before new API/worker versions start.
- **Zero-downtime worker deploys:** workers stop taking new jobs on SIGTERM, finish the current *turn*, checkpoint, exit; a new worker resumes the trial.
- **Feature flags:** v2/v3 features (objections, witnesses, uploads) behind flags (PostHog) for gradual rollout.

### 14.1 Repository layout
```
decision-court/
├── apps/
│   ├── web/                 # Next.js
│   └── api/                 # FastAPI (routes, auth, SSE)
├── packages/
│   └── court/               # orchestrator, agents, prompts, gateway (used by worker)
│       ├── agents/
│       ├── prompts/         # one .md per role, versioned
│       ├── orchestrator/    # state machine, reducer, phase scripts
│       └── gateway/
├── worker/                  # ARQ entrypoint
├── evals/
├── infra/                   # docker-compose, railway.json
└── docs/HLD.md
```

---

## 15. Key design decisions

| # | Decision | Chosen | Alternatives | Rationale |
|---|---|---|---|---|
| D1 | Reasoning-tier model for judge/lawyers | **Open** — `claude-sonnet-5-5` (≈$0.29/trial) vs `claude-opus-5-5` (≈$0.56/trial) | — | Decide after a quality eval on 20 cases; config-only switch |
| D2 | Orchestration | **LangGraph** `StateGraph` **generated from the phase script** (one node per turn, built in a loop at startup, so the drawn graph shows the whole trial; Postgres checkpointer; `interrupt()` for user pauses) | Hand-written asyncio state machine, CrewAI, Managed Agents | Built-in checkpointing, human-in-the-loop and streaming; widely used in industry. Same concepts as §6 (state, reducers, checkpoints) — §6 describes the behaviour the graph must implement. Decided 2026-12-23 |
| D3 | Event transport | Redis Streams + SSE | Pub/Sub + WebSockets, Supabase Realtime | Replay on reconnect, one-way traffic, serverless-friendly |
| D4 | Vector store | pgvector in Postgres | Pinecone, Qdrant | One database, transactional with case data, small scale |
| D5 | Agent outputs | Structured outputs (JSON schema) | Free text + regex, forced tool calls | Reliable parsing; forced tool_choice unsupported on current Opus/Sonnet |
| D6 | Witness web search | Claude server-side `web_search` tool | Tavily / Exa | One vendor, built-in citations; revisit if cost/quality is poor |
| D7 | API ↔ worker split | Separate services | Background tasks in API | Long-running jobs, independent scaling, safe deploys |
| D8 | Language split | TS frontend, Python backend | Full-stack TS | Python is the AI-engineering lingua franca; shows service boundary design |
| D9 | Getting facts from the user | **v1: intake questions only.** The Intake agent asks clarifying questions before the trial; the answers become `case_facts` in state, which all agents can read. The trial then runs without pausing | Mid-trial witness-stand questions via `interrupt()` (`examine` step kind: one node writes the question, the next node pauses) | Simpler first build; learn `interrupt()` once the basic graph works. Witness stand stays v2 (F10). Decided 2026-12-23 |
| D10 | LLM provider | **Free, open-weight models through an OpenAI-compatible API** (hosted free tier such as Groq or OpenRouter, or local Ollama), chosen by config. The gateway is provider-agnostic, so Claude or another paid API can be added later without touching agents | Claude API (paid; prepaid credit needed) | User decision 2026-12-23: no paid API for now. Trade-offs: free tiers have daily request caps (a trial is ~25 calls), weaker long-form reasoning than frontier models, structured output support varies by model (validate with Pydantic + 1 retry). Sections 3, 5 and 9 assume Claude and are superseded where they conflict |

---

## 16. Risks & open questions

| Risk / question | Mitigation / next step |
|---|---|
| Trials feel repetitive or lawyers agree too easily | Distinct lawyer prompts with mandated stance; per-round "new argument" requirement; eval for repetition |
| Judge simply follows the jury majority | Judge prompt requires independent reasoning + conditions; measure agreement rate |
| Cost overrun at launch spike | Global cap + waitlist mode toggle |
| 4-minute target missed | Parallel juror calls, shorter turns, stream tokens so it *feels* fast |
| Sensitive personal decisions (health, relationships) | Intake routes to gentler "advisory panel" mode or declines with resources — decide policy before launch |
| Name / visual identity | Avoid real court insignia; original art |

---

## 17. Roadmap mapping

| Milestone | Scope | Exit criteria |
|---|---|---|
| **M1 — Walking skeleton** (wk 1) | Monorepo, Docker Compose, auth, file case, 2 lawyers + judge verdict, SSE | One trial streams end-to-end locally |
| **M2 — v1 courtroom** (wk 2–3) | Full phase script, 3 jurors + mood meter, checkpoints/resume, history, replay | Kill worker mid-trial → resumes |
| **M3 — Public beta** (wk 4–5) | Intake safety, quotas, spend cap, share pages, legal pages, observability, deploy | Sanity + format evals green in CI; deployed |
| **M4 — v2** (wk 6–7) | Objections, witnesses + web search, user-as-witness, custom juries | Objection precision eval ≥ 85 % |
| **M5 — v3** (wk 8–10) | Evidence uploads/RAG, fact verifier, appeals, payments | Grounding ≥ 90 % |
