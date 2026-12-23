# API

Writes questions that fit a decision, takes the answers, runs its trial in the background, and streams every event to the browser.

```bash
# Real AI agents, using the key in packages/court/.env
uv run --env-file ../../packages/court/.env --env-file .env uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3

# Fake agents: free, no key needed
COURT_AGENTS=fake uv run uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3
```

## Who used the site

Each case is added to `data/cases.db` (SQLite): the visitor's name, the question and the verdict. Their answers are not
saved. The owner sees the list at `/admin` on the website, using the password in `.env`:

```bash
cp .env.example .env   # then set ADMIN_PASSWORD
```

These are people's names and personal decisions: never commit `data/`, and only serve the site over HTTPS.

Trials are kept in memory for now, so they are lost when the server restarts. Run a single worker process.
