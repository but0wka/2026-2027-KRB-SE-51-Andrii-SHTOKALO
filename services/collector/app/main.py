"""Collector: polls the GitHub REST API on a schedule and stores raw events.

HTTP endpoints are only for operations: /health (Docker healthcheck) and
/metrics (Prometheus, lab 5).
"""

import logging
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from .config import load_settings
from .db import make_pool, ping
from .github import GitHubClient
from .sync import run_cycle

log = logging.getLogger("collector")
pool = make_pool()
stop = threading.Event()


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = load_settings()
    pool.open(wait=True, timeout=30)
    gh = GitHubClient(settings.github_token)
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        run_cycle,
        "interval",
        minutes=settings.interval_minutes,
        args=(pool, gh, settings, stop),
        next_run_time=datetime.now(timezone.utc) + timedelta(seconds=5),
        max_instances=1,
        coalesce=True,
        id="collect",
    )
    scheduler.start()
    log.info("collector started, interval %s min, history %s days", settings.interval_minutes, settings.history_days)
    yield
    # Graceful shutdown on SIGTERM: let the current repository finish, then stop.
    stop.set()
    scheduler.shutdown(wait=True)
    gh.close()
    pool.close()
    log.info("collector stopped")


app = FastAPI(title="DORA Meter collector", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
def health():
    if not ping(pool):
        return JSONResponse({"status": "fail", "database": "unreachable"}, status_code=503)
    return {"status": "ok"}


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
