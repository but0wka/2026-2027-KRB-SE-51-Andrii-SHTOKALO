"""Calculator: applies ADR-001 rules and computes DORA metrics on a schedule.

HTTP endpoints are only for operations: /health (Docker healthcheck) and
/metrics (Prometheus, lab 5).
"""

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from .config import load_settings
from .db import make_pool, ping
from .job import run_calculation

log = logging.getLogger("calculator")
pool = make_pool()


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = load_settings()
    pool.open(wait=True, timeout=30)
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        run_calculation,
        "interval",
        seconds=settings.interval_seconds,
        args=(pool, settings),
        next_run_time=datetime.now(timezone.utc) + timedelta(seconds=3),
        max_instances=1,
        coalesce=True,
        id="calculate",
    )
    scheduler.start()
    log.info("calculator started, interval %s s, periods %s days", settings.interval_seconds, settings.periods)
    yield
    # Graceful shutdown on SIGTERM: the current run is short, wait for it.
    scheduler.shutdown(wait=True)
    pool.close()
    log.info("calculator stopped")


app = FastAPI(title="DORA Meter calculator", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
def health():
    if not ping(pool):
        return JSONResponse({"status": "fail", "database": "unreachable"}, status_code=503)
    return {"status": "ok"}


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
