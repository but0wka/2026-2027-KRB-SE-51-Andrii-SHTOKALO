# DORA Meter, Calculator: applies ADR-001 rules and computes DORA metrics.
# Multi-stage build: the builder stage installs dependencies, the runtime stage
# gets only the ready virtualenv and the source code (see ADR-003).

ARG PYTHON_IMAGE=python:3.12-slim-trixie

# ---------- Stage 1: builder ----------
FROM ${PYTHON_IMAGE} AS builder

ENV PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /build
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Dependency manifest first: this layer and the next one are rebuilt only when
# requirements.txt changes, not on every change of the source code.
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

# ---------- Stage 2: runtime ----------
FROM ${PYTHON_IMAGE} AS runtime

LABEL org.opencontainers.image.title="dorameter-calculator" \
      org.opencontainers.image.description="Calculator: applies ADR-001 rules and computes DORA metrics" \
      org.opencontainers.image.source="https://github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    PORT=8000

# Security updates of Debian packages. The official base image is rebuilt only
# every few weeks; Trivy in CI blocks HIGH/CRITICAL CVEs that already have a fix.
RUN apt-get update \
 && apt-get upgrade -y \
 && rm -rf /var/lib/apt/lists/*

# Unprivileged system user with a fixed UID: no password, no shell, no home.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
# Source code goes last because it changes most often. The files stay owned by
# root, so the app user can read them but cannot modify them.
COPY app ./app

USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-m", "app.healthcheck"]
# Exec form: python runs as PID 1 and receives SIGTERM directly (graceful shutdown).
CMD ["python", "-m", "app"]
