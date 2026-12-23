# The courtRoom: web app

Next.js app that shows a trial as a 3D courtroom.

| Page | What it does |
|---|---|
| `/` | Welcome screen, with a recorded trial (`src/data/quit-job.json`) |
| `/new` | The form for filing a decision |
| `/trial/[id]` | Watch a trial live, while the AI agents are running it |
| `/admin` | The owner's list of names, questions and verdicts. Needs the password from `apps/api/.env` |

```bash
npm install
npm run dev     # http://localhost:3000
```

Filing a decision needs the API to be running: see `apps/api/README.md`. If it is not at `http://localhost:8000`,
set `NEXT_PUBLIC_API_URL` before `npm run dev` or `npm run build`.

## How it works

```
trial events  ->  BeatBuilder  ->  TrialPlayer  ->  React (captions, jury mood, verdict)
(backend JSON)    (short moments)  (the clock)  ->  CourtroomStage (Three.js)
```

- `src/lib/trial/events.ts`: the event contract with the backend (`packages/court/.../runner.py`).
- `src/lib/trial/beats.ts`: turns events into beats, each shown for as long as it takes to read.
- `src/lib/trial/player.ts`: play, pause, speed, next. No React and no 3D, so it is easy to test.
- `src/components/useLiveTrial.ts`: receives a running trial's events (Server-Sent Events) and feeds them to the player.
- `src/three/`: the courtroom. `stage.ts` ties it together; `room.ts`, `actor.ts`, `judgeOutfit.ts` and `gavel.ts` build the parts.
- `src/components/`: the interface. If 3D is not available, the trial still plays with captions.

To record a new trial, from `packages/court`:

```bash
RECORD=../../apps/web/src/data/my-trial.json uv run python scratch/real_trial.py "Your question?" "fact" "fact"
```
