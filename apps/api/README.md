# API

Writes questions that fit a decision, takes the answers, runs its trial in the background, and streams every event to the browser.

```bash
# Real AI agents, using the key in packages/court/.env
uv run --env-file ../../packages/court/.env uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3

# Fake agents: free, no key needed
COURT_AGENTS=fake uv run uvicorn court_api.main:app --port 8000 --timeout-graceful-shutdown 3
```

Trials are kept in memory for now, so they are lost when the server restarts. Run a single worker process.
