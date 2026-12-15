"""One collection cycle: pull raw events of every repository from GitHub into PostgreSQL.

What counts as a deployment is decided by the repository mode (ADR-001):
  * workflow: completed runs of the deploy workflow on the default branch;
  * release:  published releases that are neither drafts nor prereleases.
Failure classification is not done here: the calculator does it.
"""

import logging
import threading
import time
from datetime import UTC, datetime, timedelta
from urllib.parse import quote, urlencode

import httpx
from prometheus_client import Counter, Histogram
from psycopg import Connection
from psycopg_pool import ConnectionPool

from .config import Settings
from .github import GitHubClient

log = logging.getLogger(__name__)

REPO_SYNCS = Counter("dora_collector_repo_syncs_total", "Repository sync attempts", ["result"])
CYCLE_SECONDS = Histogram(
    "dora_collector_cycle_seconds", "Duration of a full collection cycle", buckets=(1, 5, 15, 30, 60, 120, 300, 600)
)


class SyncError(Exception):
    """Problem with one repository that should be shown to the user."""


def run_cycle(pool: ConnectionPool, gh: GitHubClient, settings: Settings, stop: threading.Event) -> None:
    started = time.monotonic()
    with pool.connection() as conn:
        conn.execute("UPDATE collector_state SET last_cycle_started = now()")
        repos = conn.execute("SELECT id, full_name, mode, deploy_workflow FROM repository ORDER BY id").fetchall()

    for repo in repos:
        if stop.is_set():
            log.info("shutdown requested, cycle interrupted before %s", repo["full_name"])
            break
        try:
            with pool.connection() as conn:  # one transaction per repository
                sync_repository(conn, gh, settings, repo)
                conn.execute(
                    "UPDATE repository SET last_synced_at = now(), last_sync_error = NULL WHERE id = %s",
                    (repo["id"],),
                )
            REPO_SYNCS.labels(result="ok").inc()
            log.info("synced %s", repo["full_name"])
        except Exception as exc:  # one broken repository must not stop the others
            REPO_SYNCS.labels(result="error").inc()
            if isinstance(exc, (SyncError, httpx.HTTPError)):
                log.warning("sync of %s failed: %s", repo["full_name"], exc)
            else:
                log.exception("unexpected error while syncing %s", repo["full_name"])
            with pool.connection() as conn:
                conn.execute(
                    "UPDATE repository SET last_sync_error = %s WHERE id = %s",
                    (str(exc).splitlines()[0][:500], repo["id"]),
                )

    with pool.connection() as conn:
        conn.execute(
            "UPDATE collector_state SET last_cycle_finished = now(), rate_limit_remaining = %s, rate_limit_reset = %s",
            (gh.rate_limit_remaining, gh.rate_limit_reset),
        )
    CYCLE_SECONDS.observe(time.monotonic() - started)


def sync_repository(conn: Connection, gh: GitHubClient, settings: Settings, repo: dict) -> None:
    name = repo["full_name"]
    since = datetime.now(UTC) - timedelta(days=settings.history_days)

    response = gh.get(f"/repos/{name}")
    if response.status_code == 404:
        raise SyncError("repository not found or the token has no access to it")
    response.raise_for_status()
    branch = response.json()["default_branch"]
    conn.execute("UPDATE repository SET default_branch = %s WHERE id = %s", (branch, repo["id"]))

    if repo["mode"] == "workflow":
        _sync_workflow_runs(conn, gh, settings, repo, branch, since)
    else:
        _sync_releases(conn, gh, settings, repo, since)
    _load_commits(conn, gh, settings, repo)
    _sync_incidents(conn, gh, settings, repo, since)


# ---------- conditional requests (NFR-05) ----------


def _cache_key(path: str, params: dict) -> str:
    return f"{path}?{urlencode(sorted(params.items()))}"


def _get_conditional(conn: Connection, gh: GitHubClient, repo_id: int, path: str, params: dict):
    """Return (response, cache key); response is None when GitHub says 304 Not Modified."""
    key = _cache_key(path, params)
    row = conn.execute("SELECT etag FROM http_cache WHERE repo_id = %s AND url = %s", (repo_id, key)).fetchone()
    response = gh.get(path, params=params, etag=row["etag"] if row else None)
    if response.status_code == 304:
        return None, key
    return response, key


def _save_etag(conn: Connection, repo_id: int, key: str, response: httpx.Response) -> None:
    etag = response.headers.get("ETag")
    if etag:
        conn.execute(
            "INSERT INTO http_cache (repo_id, url, etag) VALUES (%s, %s, %s) "
            "ON CONFLICT (repo_id, url) DO UPDATE SET etag = EXCLUDED.etag",
            (repo_id, key, etag),
        )


# ---------- deployments ----------


def _sync_workflow_runs(conn, gh, settings, repo, branch, since) -> None:
    path = f"/repos/{repo['full_name']}/actions/workflows/{quote(repo['deploy_workflow'])}/runs"
    params = {"branch": branch, "status": "completed", "created": f">={since:%Y-%m-%d}", "per_page": 100}
    response, key = _get_conditional(conn, gh, repo["id"], path, params)
    if response is None:
        return
    if response.status_code == 404:
        raise SyncError(f"workflow {repo['deploy_workflow']} not found in the repository")
    response.raise_for_status()

    for run in gh.pages(response, "workflow_runs", settings.max_pages):
        if run["conclusion"] not in ("success", "failure"):
            continue  # cancelled, skipped, etc. are not deployments
        conn.execute(
            "INSERT INTO deployment (repo_id, source, external_id, sha, deployed_at, conclusion, url) "
            "VALUES (%s, 'workflow_run', %s, %s, %s, %s, %s) "
            "ON CONFLICT (repo_id, source, external_id) DO UPDATE "
            "SET conclusion = EXCLUDED.conclusion, deployed_at = EXCLUDED.deployed_at",
            (repo["id"], run["id"], run["head_sha"], run["updated_at"], run["conclusion"], run["html_url"]),
        )
    _save_etag(conn, repo["id"], key, response)


def _sync_releases(conn, gh, settings, repo, since) -> None:
    name = repo["full_name"]
    response, key = _get_conditional(conn, gh, repo["id"], f"/repos/{name}/releases", {"per_page": 100})
    if response is None:
        return
    response.raise_for_status()

    for release in gh.pages(response, None, settings.max_pages):
        if release["draft"] or release["prerelease"] or not release["published_at"]:
            continue
        if datetime.fromisoformat(release["published_at"]) < since:
            continue
        exists = conn.execute(
            "SELECT 1 FROM deployment WHERE repo_id = %s AND source = 'release' AND external_id = %s",
            (repo["id"], release["id"]),
        ).fetchone()
        if exists:
            continue
        commit = gh.get(f"/repos/{name}/commits/{quote(release['tag_name'], safe='')}")
        commit.raise_for_status()
        conn.execute(
            "INSERT INTO deployment (repo_id, source, external_id, sha, tag, deployed_at, conclusion, url) "
            "VALUES (%s, 'release', %s, %s, %s, %s, 'success', %s)",
            (
                repo["id"],
                release["id"],
                commit.json()["sha"],
                release["tag_name"],
                release["published_at"],
                release["html_url"],
            ),
        )
    _save_etag(conn, repo["id"], key, response)


# ---------- commits of each deployment (lead time, reverts, hotfixes) ----------


def _load_commits(conn, gh, settings, repo) -> None:
    name = repo["full_name"]
    pending = conn.execute(
        "SELECT id, sha, deployed_at FROM deployment WHERE repo_id = %s AND NOT commits_loaded "
        "ORDER BY deployed_at LIMIT %s",
        (repo["id"], settings.max_deployments_per_cycle),
    ).fetchall()

    for dep in pending:
        previous = conn.execute(
            "SELECT sha FROM deployment WHERE repo_id = %s AND conclusion = 'success' "
            "AND deployed_at < %s AND sha <> %s ORDER BY deployed_at DESC LIMIT 1",
            (repo["id"], dep["deployed_at"], dep["sha"]),
        ).fetchone()
        commits = []
        if previous:
            response = gh.get(f"/repos/{name}/compare/{previous['sha']}...{dep['sha']}")
            if response.status_code == 200:
                commits = response.json()["commits"]  # at most 250, enough for one deployment
        if not commits:
            response = gh.get(f"/repos/{name}/commits/{dep['sha']}")
            response.raise_for_status()
            commits = [response.json()]

        for item in commits:
            conn.execute(
                "INSERT INTO git_commit (repo_id, sha, committed_at, message) VALUES (%s, %s, %s, %s) "
                "ON CONFLICT DO NOTHING",
                (repo["id"], item["sha"], item["commit"]["committer"]["date"], item["commit"]["message"]),
            )
            conn.execute(
                "INSERT INTO deployment_commit (deployment_id, repo_id, sha) VALUES (%s, %s, %s) "
                "ON CONFLICT DO NOTHING",
                (dep["id"], repo["id"], item["sha"]),
            )
        conn.execute("UPDATE deployment SET commits_loaded = true WHERE id = %s", (dep["id"],))


# ---------- incidents ----------


def _sync_incidents(conn, gh, settings, repo, since) -> None:
    path = f"/repos/{repo['full_name']}/issues"
    params = {"labels": "incident", "state": "all", "since": f"{since:%Y-%m-%dT00:00:00Z}", "per_page": 100}
    response, key = _get_conditional(conn, gh, repo["id"], path, params)
    if response is None:
        return
    response.raise_for_status()

    for issue in gh.pages(response, None, settings.max_pages):
        if "pull_request" in issue:
            continue
        conn.execute(
            "INSERT INTO incident (repo_id, number, title, created_at, closed_at) VALUES (%s, %s, %s, %s, %s) "
            "ON CONFLICT (repo_id, number) DO UPDATE SET title = EXCLUDED.title, closed_at = EXCLUDED.closed_at",
            (repo["id"], issue["number"], issue["title"], issue["created_at"], issue["closed_at"]),
        )
    _save_etag(conn, repo["id"], key, response)
