# syntax=docker/dockerfile:1
# Kokoro TTS service. Build from this folder:  docker build services/tts-service
#
# The model weights (~330 MB) are not baked in: they download on first start into
# HF_HOME, which Compose mounts as a named volume, so they survive rebuilds.

ARG PYTHON_VERSION=3.12

# ── 1. Build the virtualenv with uv ─────────────────────────────────────────
FROM python:${PYTHON_VERSION}-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.12.22 /uv /bin/uv
# Fewer parallel downloads: a burst of DNS lookups can overwhelm a home router.
ENV UV_COMPILE_BYTECODE=1 \
    UV_CONCURRENT_DOWNLOADS=4 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
# CPU-only torch comes from the index pinned in pyproject.toml.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

# ── 2. Runtime: the same Python, the virtualenv and the code ────────────────
FROM python:${PYTHON_VERSION}-slim
RUN useradd --create-home --uid 1000 app \
 && mkdir -p /models \
 && chown app:app /models
WORKDIR /app
COPY --from=build /app/.venv /app/.venv
COPY app.py words.py ./

ENV PATH=/app/.venv/bin:$PATH \
    HF_HOME=/models \
    PYTHONUNBUFFERED=1

USER app
EXPOSE 8000

# Ready only after Kokoro has loaded and warmed up (see /readyz in app.py).
HEALTHCHECK --interval=10s --timeout=5s --start-period=300s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/readyz', timeout=4)"]

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
