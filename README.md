# The courtRoom

**Put a decision on trial.** Two AI lawyers argue for and against it, three AI jurors vote, and a judge explains the
verdict, live in a 3D courtroom with voices.

**[Open the live site](https://decision-court-gamma.vercel.app)** and click **Watch the trial** for a recorded one. It
starts at once and needs no sign-up.

![The courtroom, with the judge, a lawyer and the jury](docs/images/home.jpg)

| The prosecutor argues | The judge explains | The verdict |
|---|---|---|
| ![The prosecutor speaking, with captions](docs/images/prosecutor.jpg) | ![The judge speaking, next to the jury's mood](docs/images/judge.jpg) | ![The verdict: Do not quit your job to start a startup](docs/images/verdict.jpg) |

## What happens in a trial

1. You write a decision, such as "Should I move to another city for a new job?"
2. A safety check decides whether it may be argued at all. A clerk agent then writes questions that fit it.
3. Your answers become numbered case facts, and three jurors with different outlooks are created for your case.
4. The lawyers give openings, two rounds of arguments and rebuttals for each side, and closings. After each phase, every
   juror updates a private score from 0 (against) to 100 (for).
5. The jurors talk it over, then vote in secret. The judge explains the result, including the minority's view.

A trial makes about 40 AI calls and takes 7 to 10 minutes on a free AI plan.

## How it is built

```mermaid
flowchart LR
    Browser["Browser<br/>Next.js, React, Three.js<br/>(Vercel)"]
    subgraph AWS["AWS EC2, Docker Compose"]
        Caddy["Caddy<br/>HTTPS"] --> API["FastAPI"]
        API --> Graph["LangGraph<br/>trial engine"]
        API --> Voice["Phonon<br/>text to speech"]
        API --> DB[("SQLite")]
    end
    Browser -- "file a case" --> Caddy
    Caddy -- "live events (SSE) and audio" --> Browser
    Graph --> LLM["Open models<br/>on Groq"]
```

| Folder | What is in it |
|---|---|
| [`packages/court`](packages/court) | The trial engine: LangGraph graph, agents, prompts and AI gateway |
| [`apps/api`](apps/api) | FastAPI: files cases, streams trials, makes voices, checks safety |
| [`apps/web`](apps/web) | Next.js website with the 3D courtroom |
| [`infra`](infra) | Docker Compose, Caddy and the deployment guide |
| [`docs/HLD.md`](docs/HLD.md) | The original design, which plans further than what is built |

## Decisions worth a look

- **Code runs the trial, AI only speaks.** The order of a trial is a [fixed script](packages/court/src/court/orchestrator/script.py)
  that becomes a LangGraph graph. Code counts the votes, so the judge can explain a ruling but never change it.
- **Agents see only what they should.** Each prompt is built from a [visibility table](packages/court/src/court/agents/context.py):
  lawyers can't read the jury room, and jurors can't see each other's votes.
- **What visitors write is treated as data.** It is escaped and wrapped in tags, to make prompt injection harder.
- **Built for free AI limits.** The [gateway](packages/court/src/court/agents/gateway.py) checks JSON replies against a schema,
  waits out short rate limits and switches to a backup model when a daily limit is used up. A failed step is retried
  without starting the trial again.
- **Refreshing is safe.** A page that reconnects to a running trial gets the events it missed.
- **Voices run on our own server.** Phonon makes each sentence on the CPU, and the audio is the clock for captions and lip
  movement. If a voice fails, the captions carry on.
- **Little is kept.** Only the name, question and verdict are saved. The rest of a trial is cleared a minute after it ends.

## Run it on your computer

You need [uv](https://docs.astral.sh/uv/) and Node.js 22. This uses fake agents, so it is free and needs no key:

```bash
cd apps/api && COURT_AGENTS=fake TRIALS_PER_VISITOR=0 uv run uvicorn court_api.main:app --port 8000
```

In a second terminal:

```bash
cd apps/web && npm install && npm run dev
```

Open http://localhost:3000. The first start downloads the voice model, about 65 MB.

For real agents, copy `packages/court/.env.example` to `packages/court/.env`, add a free [Groq](https://console.groq.com/keys)
key, and see [`apps/api/README.md`](apps/api/README.md). To put it online, see [`infra/README.md`](infra/README.md).

## Known limits

- One live trial runs at a time, and the free AI plan allows about 7 a day.
- The lawyers sometimes state things you never told them. Treat a trial as a way to think, not as advice.
- Running trials live in memory, so a server restart ends them.
- There are no automated tests yet.

## Credits

- 3D people and animations: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT
  ([notice](apps/web/public/models/LICENSE-rocketbox.md))
- Voices: [Phonon](https://docs.gradium.ai/guides/on-device-overview.md), Apache 2.0
- Fonts: Libre Caslon Display and Libre Franklin, SIL Open Font License
- Built by [Karan Chaudhary](https://github.com/karan7037pr) with the help of Claude Code
