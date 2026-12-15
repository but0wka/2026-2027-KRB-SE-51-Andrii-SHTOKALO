"""Web App / API: dashboard, repository management, CSV export and /metrics.

The web service never talks to GitHub: it only reads what the collector and the
calculator wrote to PostgreSQL. That keeps it stateless (12-Factor VI), so
several replicas can run behind the reverse proxy (NFR-03).
"""

import csv
import io
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from prometheus_client import CONTENT_TYPE_LATEST, REGISTRY, Counter, Gauge, Histogram, generate_latest
from prometheus_client.core import GaugeMetricFamily

from .db import make_pool, ping
from .levels import metric_level, overall_level

log = logging.getLogger("web")
BASE = Path(__file__).parent
PERIODS = (7, 30, 90)
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
WORKFLOW_RE = re.compile(r"^[A-Za-z0-9_.-]+\.ya?ml$")

# Image tag of the running release (sha-<commit> or labN), set by Compose from
# IMAGE_TAG; the CD smoke test compares it with the tag it has just deployed.
VERSION = os.environ.get("APP_VERSION", "dev")

pool = make_pool(max_size=8)
templates = Jinja2Templates(directory=BASE / "templates")

# RED metrics (Rate, Errors, Duration). The 0.3 s bucket matches the latency
# SLO of NFR-01, so the share of requests faster than 300 ms is exact.
LATENCY_BUCKETS = (0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1.0, 2.5, 5.0, 10.0)
HTTP_REQUESTS = Counter("http_requests_total", "HTTP requests", ["method", "route", "status"])
HTTP_LATENCY = Histogram(
    "http_request_duration_seconds", "HTTP request latency", ["method", "route"], buckets=LATENCY_BUCKETS
)
BUILD_INFO = Gauge("dorameter_build_info", "Running release of the web service", ["version"])
BUILD_INFO.labels(VERSION).set(1)


class SnapshotCollector:
    """Exposes the latest 30-day DORA metrics of every repository (US-14)."""

    def collect(self):
        family = GaugeMetricFamily("dora_metric", "Latest DORA metric for the last 30 days", labels=["repo", "metric"])
        try:
            with pool.connection(timeout=2) as conn:
                rows = conn.execute(
                    "SELECT DISTINCT ON (s.repo_id, s.metric) r.full_name, s.metric, s.value "
                    "FROM metric_snapshot s JOIN repository r ON r.id = s.repo_id "
                    "WHERE s.period_days = 30 AND s.value IS NOT NULL "
                    "ORDER BY s.repo_id, s.metric, s.period_end DESC"
                ).fetchall()
        except Exception:
            rows = []
        for row in rows:
            family.add_metric([row["full_name"], row["metric"]], row["value"])
        yield family


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open(wait=True, timeout=30)
    REGISTRY.register(SnapshotCollector())
    log.info("web started")
    yield
    pool.close()
    log.info("web stopped")


app = FastAPI(title="DORA Meter", lifespan=lifespan, docs_url="/api/docs", redoc_url=None)
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.middleware("http")
async def red_metrics(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    route = request.scope.get("route")
    path = getattr(route, "path", "unmatched")
    HTTP_REQUESTS.labels(request.method, path, str(response.status_code)).inc()
    HTTP_LATENCY.labels(request.method, path).observe(time.perf_counter() - started)
    return response


def _period(days: int) -> int:
    return days if days in PERIODS else 30


def _latest_metrics(conn, repo_id: int, days: int) -> dict[str, float | None]:
    rows = conn.execute(
        "SELECT metric, value FROM metric_snapshot WHERE repo_id = %s AND period_days = %s "
        "AND period_end = (SELECT max(period_end) FROM metric_snapshot WHERE repo_id = %s AND period_days = %s)",
        (repo_id, days, repo_id, days),
    ).fetchall()
    return {row["metric"]: row["value"] for row in rows}


def _get_repo(conn, repo_id: int) -> dict:
    repo = conn.execute("SELECT * FROM repository WHERE id = %s", (repo_id,)).fetchone()
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")
    return repo


# ---------- pages ----------


@app.get("/", response_class=HTMLResponse)
def index(request: Request, days: int = 30, error: str | None = None):
    days = _period(days)
    with pool.connection() as conn:
        repos = conn.execute("SELECT * FROM repository ORDER BY full_name").fetchall()
        for repo in repos:
            repo["metrics"] = _latest_metrics(conn, repo["id"], days)
            repo["level"] = overall_level(repo["metrics"])
    return templates.TemplateResponse(
        request, "index.html", {"repos": repos, "days": days, "periods": PERIODS, "error": error}
    )


@app.post("/repos")
def add_repo(full_name: str = Form(...), mode: str = Form("workflow"), deploy_workflow: str = Form("deploy.yml")):
    full_name = full_name.strip().removeprefix("https://github.com/").strip("/")
    if not REPO_RE.match(full_name):
        return RedirectResponse("/?error=Вкажіть+репозиторій+у+форматі+owner/repo", status_code=303)
    if mode not in ("workflow", "release") or not WORKFLOW_RE.match(deploy_workflow):
        return RedirectResponse("/?error=Некоректне+правило+розгортання", status_code=303)
    with pool.connection() as conn:
        conn.execute(
            "INSERT INTO repository (full_name, mode, deploy_workflow) VALUES (%s, %s, %s) "
            "ON CONFLICT (full_name) DO NOTHING",
            (full_name, mode, deploy_workflow),
        )
    log.info("repository %s added (%s)", full_name, mode)
    return RedirectResponse("/", status_code=303)


@app.post("/repos/{repo_id}/delete")
def delete_repo(repo_id: int):
    with pool.connection() as conn:
        conn.execute("DELETE FROM repository WHERE id = %s", (repo_id,))  # cascades to all its data
    return RedirectResponse("/", status_code=303)


@app.post("/repos/{repo_id}/rules")
def change_rules(repo_id: int, mode: str = Form(...), deploy_workflow: str = Form("deploy.yml")):
    if mode not in ("workflow", "release") or not WORKFLOW_RE.match(deploy_workflow):
        raise HTTPException(status_code=422, detail="Invalid rule")
    with pool.connection() as conn:
        _get_repo(conn, repo_id)
        conn.execute(
            "UPDATE repository SET mode = %s, deploy_workflow = %s, last_synced_at = NULL WHERE id = %s",
            (mode, deploy_workflow, repo_id),
        )
        # Collected events depend on the rule: drop them so the collector imports them again (US-03).
        for table in ("deployment", "http_cache", "metric_snapshot", "incident"):
            # table names come from the fixed tuple above, never from user input
            conn.execute(f"DELETE FROM {table} WHERE repo_id = %s", (repo_id,))  # noqa: S608
    return RedirectResponse(f"/repos/{repo_id}", status_code=303)


@app.get("/repos/{repo_id}", response_class=HTMLResponse)
def repo_page(request: Request, repo_id: int, days: int = 30):
    days = _period(days)
    with pool.connection() as conn:
        repo = _get_repo(conn, repo_id)
        metrics = _latest_metrics(conn, repo_id, days)
        deployments = conn.execute(
            "SELECT d.*, (SELECT count(*) FROM deployment_commit dc WHERE dc.deployment_id = d.id) AS commits "
            "FROM deployment d WHERE d.repo_id = %s AND d.deployed_at >= now() - make_interval(days => %s) "
            "ORDER BY d.deployed_at DESC",
            (repo_id, days),
        ).fetchall()
    levels = {m: metric_level(m, v) for m, v in metrics.items()}
    return templates.TemplateResponse(
        request,
        "repo.html",
        {
            "repo": repo,
            "metrics": metrics,
            "levels": levels,
            "level": overall_level(metrics),
            "deployments": deployments,
            "days": days,
            "periods": PERIODS,
        },
    )


@app.get("/repos/{repo_id}/export.csv")
def export_csv(repo_id: int, days: int = 30):
    days = _period(days)
    with pool.connection() as conn:
        repo = _get_repo(conn, repo_id)
        rows = conn.execute(
            "SELECT metric, period_start, period_end, value, computed_at FROM metric_snapshot "
            "WHERE repo_id = %s AND period_days = %s ORDER BY period_end, metric",
            (repo_id, days),
        ).fetchall()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["repository", "metric", "period_start", "period_end", "value", "computed_at"])
    for row in rows:
        writer.writerow(
            [
                repo["full_name"],
                row["metric"],
                row["period_start"].isoformat(),
                row["period_end"].isoformat(),
                row["value"],
                row["computed_at"].isoformat(),
            ]
        )
    filename = f"dora-{repo['full_name'].replace('/', '-')}-{days}d.csv"
    return Response(
        buffer.getvalue().encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/status", response_class=HTMLResponse)
def status_page(request: Request):
    with pool.connection() as conn:
        state = conn.execute("SELECT * FROM collector_state").fetchone()
        repos = conn.execute(
            "SELECT full_name, last_synced_at, last_sync_error FROM repository ORDER BY full_name"
        ).fetchall()
    return templates.TemplateResponse(request, "status.html", {"state": state, "repos": repos})


# ---------- JSON API and operations ----------


@app.get("/api/repos")
def api_repos(days: int = 30):
    days = _period(days)
    with pool.connection() as conn:
        repos = conn.execute("SELECT id, full_name, mode, last_synced_at FROM repository ORDER BY id").fetchall()
        for repo in repos:
            repo["metrics"] = _latest_metrics(conn, repo["id"], days)
    return {"period_days": days, "repositories": repos}


@app.get("/health")
def health():
    if not ping(pool):
        return JSONResponse({"status": "fail", "database": "unreachable", "version": VERSION}, status_code=503)
    return {"status": "ok", "version": VERSION}


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
