# The backend: API and trial engine. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t court-api .

FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /src
# Packages first: they change rarely, so later builds can reuse this step.
COPY apps/api/pyproject.toml apps/api/uv.lock apps/api/README.md apps/api/
COPY packages/court/pyproject.toml packages/court/README.md packages/court/
RUN cd apps/api && uv sync --frozen --no-dev --no-install-project --no-install-package court
COPY apps/api apps/api
COPY packages/court packages/court
RUN cd apps/api && uv sync --frozen --no-dev --no-editable
# Put the voice model in the image, so the server starts without downloading anything.
ENV HF_HOME=/models
RUN apps/api/.venv/bin/python -c "from court_api.voice import load_model; load_model()"

FROM python:3.14-slim
RUN useradd --create-home court && mkdir -p /app/data && chown court /app/data
COPY --from=build /src/apps/api/.venv /src/apps/api/.venv
COPY --from=build /models /models
ENV PATH="/src/apps/api/.venv/bin:$PATH" PYTHONUNBUFFERED=1 HF_HOME=/models HF_HUB_OFFLINE=1
WORKDIR /app
USER court
EXPOSE 8000
HEALTHCHECK --interval=30s --start-period=10s \
  CMD ["python", "-c", "import urllib.request as r; r.urlopen('http://localhost:8000/healthz', timeout=3)"]
# One process only: running trials live in its memory.
# No access log: it would keep visitors' IP addresses.
CMD ["uvicorn", "court_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "3", "--no-access-log"]
