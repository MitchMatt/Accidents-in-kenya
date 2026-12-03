# syntax=docker/dockerfile:1.7
# One image: trains the model, builds the dashboard, serves both from FastAPI.

# ---------- 1. dashboard data + model ----------
FROM python:3.13-slim AS model
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock README.md ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project
COPY src ./src
COPY data ./data
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev \
 && uv run --no-sync kc all

# ---------- 2. web build ----------
FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY web ./
COPY --from=model /app/web/public/data ./public/data
RUN npm run build

# ---------- 3. runtime ----------
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/
WORKDIR /app
RUN useradd --create-home --uid 10001 app
COPY --from=model /app/.venv ./.venv
COPY --from=model /app/src ./src
COPY --from=model /app/artifacts ./artifacts
COPY --from=model /app/web/public/data ./web/public/data
COPY --from=web /web/dist ./web/dist
ENV PATH="/app/.venv/bin:$PATH" KC_ROOT=/app PYTHONUNBUFFERED=1
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request,sys;sys.exit(urllib.request.urlopen('http://127.0.0.1:8000/api/health').status!=200)"
CMD ["uvicorn", "kenya_crashes.api:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
