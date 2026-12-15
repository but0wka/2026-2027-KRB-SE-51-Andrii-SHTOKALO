"""One calculation run: classify deployments (ADR-001) and store metric snapshots (ADR-002)."""

import logging
import time
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from prometheus_client import Counter, Gauge, Histogram
from psycopg import Connection
from psycopg_pool import ConnectionPool

from .config import Settings
from .formulas import compute_all
from .model import Commit, Deployment, Incident
from .rules import classify

log = logging.getLogger(__name__)

RUNS = Counter("dora_calculator_runs_total", "Calculation runs", ["result"])
RUN_SECONDS = Histogram("dora_calculator_run_seconds", "Duration of a calculation run")
LAST_SUCCESS = Gauge("dora_calculator_last_success_timestamp_seconds", "Time of the last successful run")


def run_calculation(pool: ConnectionPool, settings: Settings) -> None:
    started = time.monotonic()
    try:
        with pool.connection() as conn:
            repos = conn.execute("SELECT id, full_name, mode FROM repository ORDER BY id").fetchall()
        for repo in repos:
            with pool.connection() as conn:  # one transaction per repository
                recalculate_repository(conn, repo, settings)
        RUNS.labels(result="ok").inc()
        LAST_SUCCESS.set_to_current_time()
    except Exception:
        RUNS.labels(result="error").inc()
        log.exception("calculation run failed")
    finally:
        RUN_SECONDS.observe(time.monotonic() - started)


def _load(conn: Connection, repo_id: int) -> tuple[list[Deployment], list[Incident]]:
    commits: dict[int, list[Commit]] = defaultdict(list)
    for row in conn.execute(
        "SELECT dc.deployment_id, c.sha, c.committed_at, c.message "
        "FROM deployment_commit dc JOIN git_commit c USING (repo_id, sha) WHERE dc.repo_id = %s",
        (repo_id,),
    ):
        commits[row["deployment_id"]].append(Commit(row["sha"], row["committed_at"], row["message"]))

    deployments = [
        Deployment(
            id=row["id"],
            deployed_at=row["deployed_at"],
            succeeded=row["conclusion"] == "success",
            commits=commits[row["id"]],
            tag=row["tag"],
        )
        for row in conn.execute(
            "SELECT id, deployed_at, conclusion, tag FROM deployment WHERE repo_id = %s ORDER BY deployed_at",
            (repo_id,),
        )
    ]
    incidents = [
        Incident(row["number"], row["created_at"])
        for row in conn.execute("SELECT number, created_at FROM incident WHERE repo_id = %s", (repo_id,))
    ]
    return deployments, incidents


def recalculate_repository(conn: Connection, repo: dict, settings: Settings) -> None:
    deployments, incidents = _load(conn, repo["id"])
    classify(repo["mode"], deployments, incidents, settings.failure_window_days)

    with conn.cursor() as cur:
        cur.executemany(
            "UPDATE deployment SET is_failure = %s, failure_reason = %s, is_rework = %s WHERE id = %s",
            [(d.is_failure, d.failure_reason, d.is_rework, d.id) for d in deployments],
        )

    # Periods end at the end of the current UTC day, so there is one snapshot per day.
    today = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    period_end = today + timedelta(days=1)
    rows = []
    for days in settings.periods:
        period_start = period_end - timedelta(days=days)
        for metric, value in compute_all(deployments, period_start, period_end).items():
            rows.append((repo["id"], metric, days, period_start, period_end, value))
    with conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO metric_snapshot (repo_id, metric, period_days, period_start, period_end, value) "
            "VALUES (%s, %s, %s, %s, %s, %s) "
            "ON CONFLICT (repo_id, metric, period_start, period_end) "
            "DO UPDATE SET value = EXCLUDED.value, computed_at = now()",
            rows,
        )
    log.debug("recalculated %s: %d deployments", repo["full_name"], len(deployments))
