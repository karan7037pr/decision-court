# API

Writes questions that fit a decision, takes the answers, runs its trial in the background, and streams every event to the browser.

```bash
# Real AI agents, using the key in packages/court/.env
uv run --env-file ../../packages/court/.env --env-file .env uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3

# Fake agents: free, no key needed
COURT_AGENTS=fake uv run uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3
```

## Voices

The judge and both lawyers speak, using [Phonon](https://docs.gradium.ai/guides/on-device-overview.md) (Phonon 31m and its
voices are Apache 2.0). It runs inside the API: no key, no limit, and the speeches never leave the server. The first
start downloads about 65 MB. If a voice cannot be made, the trial carries on without sound. `COURT_VOICES=off` turns
voices off.

`scripts/record_voices.py` makes voice samples, and the audio of the recorded trial on the home page.

## Who used the site

Trials are kept in memory and cleared a minute after they end. Only three things are saved, in `data/verdicts.db`
(SQLite): the visitor's name, their question and the verdict. The owner sees the list at `/admin` on the website, using the password in `.env`:

```bash
cp .env.example .env   # then set ADMIN_PASSWORD
```

These are people's names and personal decisions: never commit `data/`, and only serve the site over HTTPS.

A trial that is running when the server restarts is lost. Run a single worker process.
