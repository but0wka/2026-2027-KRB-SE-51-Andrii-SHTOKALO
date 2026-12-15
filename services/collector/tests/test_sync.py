"""Collection rules of ADR-001 checked against a fake database and a fake GitHub."""

from datetime import UTC, datetime

import httpx
import pytest

from app import sync
from app.config import Settings, load_settings

SETTINGS = Settings(github_token="", interval_minutes=10, history_days=90, max_pages=10, max_deployments_per_cycle=50)
REPO = {"id": 1, "full_name": "acme/shop", "mode": "workflow", "deploy_workflow": "deploy.yml"}
SINCE = datetime(2026, 9, 1, tzinfo=UTC)


class FakeResult:
    def __init__(self, row=None):
        self.row = row

    def fetchone(self):
        return self.row


class FakeConn:
    """Records every SQL statement; SELECT of a cached ETag returns `etag`."""

    def __init__(self, etag: str | None = None):
        self.etag = etag
        self.statements: list[tuple[str, tuple]] = []

    def execute(self, sql: str, params: tuple = ()):
        self.statements.append((sql, params))
        if sql.startswith("SELECT etag"):
            return FakeResult({"etag": self.etag} if self.etag else None)
        return FakeResult()

    def inserts(self, table: str) -> list[tuple]:
        return [params for sql, params in self.statements if sql.startswith(f"INSERT INTO {table} ")]


class FakeGitHub:
    def __init__(self, response: httpx.Response):
        self.response = response
        self.calls: list[tuple] = []

    def get(self, path, params=None, etag=None):
        self.calls.append((path, params, etag))
        return self.response

    def pages(self, first, key=None, max_pages=10):
        data = first.json()
        yield from (data[key] if key else data)


def response(status: int, body=None, etag: str | None = None) -> httpx.Response:
    request = httpx.Request("GET", "https://api.github.com/x")
    headers = {"ETag": etag} if etag else {}
    return httpx.Response(status, json=body if body is not None else {}, headers=headers, request=request)


def run(conclusion: str, run_id: int) -> dict:
    return {
        "id": run_id,
        "conclusion": conclusion,
        "head_sha": f"{run_id:040d}",
        "updated_at": "2026-12-01T10:00:00Z",
        "html_url": f"https://github.com/acme/shop/actions/runs/{run_id}",
    }


def test_cache_key_does_not_depend_on_parameter_order():
    assert sync._cache_key("/r", {"b": 2, "a": 1}) == sync._cache_key("/r", {"a": 1, "b": 2}) == "/r?a=1&b=2"


def test_only_successful_and_failed_runs_are_deployments():
    body = {"workflow_runs": [run("success", 1), run("failure", 2), run("cancelled", 3), run("skipped", 4)]}
    conn, gh = FakeConn(), FakeGitHub(response(200, body, etag='W/"v1"'))

    sync._sync_workflow_runs(conn, gh, SETTINGS, REPO, "main", SINCE)

    assert [p[1] for p in conn.inserts("deployment")] == [1, 2]
    path, params, etag = gh.calls[0]
    assert path == "/repos/acme/shop/actions/workflows/deploy.yml/runs"
    assert params["branch"] == "main" and params["status"] == "completed"
    assert etag is None
    assert conn.inserts("http_cache")[0][2] == 'W/"v1"'


def test_not_modified_response_writes_nothing():
    conn, gh = FakeConn(etag='W/"v1"'), FakeGitHub(response(304))
    sync._sync_workflow_runs(conn, gh, SETTINGS, REPO, "main", SINCE)
    assert gh.calls[0][2] == 'W/"v1"'
    assert conn.inserts("deployment") == [] and conn.inserts("http_cache") == []


def test_missing_workflow_is_reported_to_the_user():
    with pytest.raises(sync.SyncError, match="deploy.yml not found"):
        sync._sync_workflow_runs(FakeConn(), FakeGitHub(response(404)), SETTINGS, REPO, "main", SINCE)


def test_pull_requests_are_not_incidents():
    issues = [
        {"number": 7, "title": "Checkout is down", "created_at": "2026-12-02T08:00:00Z", "closed_at": None},
        {"number": 8, "title": "Fix", "created_at": "2026-12-02T09:00:00Z", "closed_at": None, "pull_request": {}},
    ]
    conn = FakeConn()
    sync._sync_incidents(conn, FakeGitHub(response(200, issues)), SETTINGS, REPO, SINCE)
    assert [p[1] for p in conn.inserts("incident")] == [7]


def test_settings_come_from_environment(monkeypatch):
    monkeypatch.setenv("COLLECT_INTERVAL_MINUTES", "15")
    monkeypatch.setenv("HISTORY_DAYS", " ")
    monkeypatch.setenv("GITHUB_TOKEN", " secret ")
    settings = load_settings()
    assert settings.interval_minutes == 15
    assert settings.history_days == 90  # empty value falls back to the default
    assert settings.github_token == "secret"


def release(release_id: int, tag: str, published: str | None, draft: bool = False, pre: bool = False) -> dict:
    return {
        "id": release_id,
        "tag_name": tag,
        "draft": draft,
        "prerelease": pre,
        "published_at": published,
        "html_url": f"https://github.com/acme/shop/releases/tag/{tag}",
    }


class RoutedGitHub(FakeGitHub):
    """Answers by path prefix instead of a single canned response."""

    def __init__(self, routes: dict[str, httpx.Response]):
        super().__init__(None)
        self.routes = routes

    def get(self, path, params=None, etag=None):
        self.calls.append((path, params, etag))
        for prefix, resp in self.routes.items():
            if path.startswith(prefix):
                return resp
        raise AssertionError(f"unexpected request {path}")


def test_only_published_releases_inside_history_are_deployments():
    releases = [
        release(1, "v1.0.0", "2026-12-01T10:00:00Z"),
        release(2, "v1.1.0-rc1", "2026-12-02T10:00:00Z", pre=True),
        release(3, "v1.1.0", None, draft=True),
        release(4, "v0.9.0", "2026-01-01T10:00:00Z"),  # older than HISTORY_DAYS
    ]
    gh = RoutedGitHub(
        {
            "/repos/acme/shop/releases": response(200, releases),
            "/repos/acme/shop/commits/": response(200, {"sha": "c" * 40}),
        }
    )
    conn = FakeConn()
    sync._sync_releases(conn, gh, SETTINGS, {**REPO, "mode": "release"}, SINCE)
    inserted = conn.inserts("deployment")
    assert [(p[1], p[3]) for p in inserted] == [(1, "v1.0.0")]
    assert inserted[0][2] == "c" * 40  # tag resolved to its commit


class RowsConn(FakeConn):
    """FakeConn whose SELECTs return prepared rows by SQL marker."""

    def __init__(self, rows: dict[str, list]):
        super().__init__()
        self.rows = rows

    def execute(self, sql, params=()):
        self.statements.append((sql, params))
        for marker, rows in self.rows.items():
            if marker in sql:
                return RowsResult(rows)
        return RowsResult([])


class RowsResult(FakeResult):
    def __init__(self, rows):
        super().__init__(rows[0] if rows else None)
        self.rows = rows

    def fetchall(self):
        return self.rows


def gh_commit(sha: str) -> dict:
    return {"sha": sha, "commit": {"committer": {"date": "2026-12-01T09:00:00Z"}, "message": f"change {sha}"}}


def test_commits_of_a_deployment_come_from_compare_with_previous_success():
    conn = RowsConn(
        {
            "NOT commits_loaded": [{"id": 10, "sha": "new", "deployed_at": SINCE}],
            "conclusion = 'success'": [{"sha": "old"}],
        }
    )
    gh = RoutedGitHub(
        {"/repos/acme/shop/compare/old...new": response(200, {"commits": [gh_commit("x1"), gh_commit("x2")]})}
    )
    sync._load_commits(conn, gh, SETTINGS, REPO)
    assert [p[1] for p in conn.inserts("git_commit")] == ["x1", "x2"]
    assert [p[0] for p in conn.inserts("deployment_commit")] == [10, 10]
    assert any(sql.startswith("UPDATE deployment SET commits_loaded") for sql, _ in conn.statements)


def test_first_deployment_takes_its_own_commit():
    conn = RowsConn({"NOT commits_loaded": [{"id": 11, "sha": "first", "deployed_at": SINCE}]})
    gh = RoutedGitHub({"/repos/acme/shop/commits/first": response(200, gh_commit("first"))})
    sync._load_commits(conn, gh, SETTINGS, REPO)
    assert [p[1] for p in conn.inserts("git_commit")] == ["first"]


def test_unknown_repository_is_reported():
    gh = RoutedGitHub({"/repos/acme/shop": response(404)})
    with pytest.raises(sync.SyncError, match="not found"):
        sync.sync_repository(FakeConn(), gh, SETTINGS, REPO)


class FakePool:
    def __init__(self, conn):
        self.conn = conn

    def connection(self):
        conn = self.conn

        class Ctx:
            def __enter__(self):
                return conn

            def __exit__(self, *exc):
                return False

        return Ctx()


def test_cycle_stores_error_of_one_repository_and_continues(monkeypatch):
    import threading

    repos = [{**REPO, "id": 1, "full_name": "acme/gone"}, {**REPO, "id": 2, "full_name": "acme/shop"}]
    conn = RowsConn({"FROM repository ORDER BY id": repos})
    synced = []

    def fake_sync(conn, gh, settings, repo):
        if repo["full_name"] == "acme/gone":
            raise sync.SyncError("repository not found or the token has no access to it")
        synced.append(repo["full_name"])

    monkeypatch.setattr(sync, "sync_repository", fake_sync)
    gh = FakeGitHub(None)
    gh.rate_limit_remaining, gh.rate_limit_reset = 4999, None

    sync.run_cycle(FakePool(conn), gh, SETTINGS, threading.Event())

    assert synced == ["acme/shop"]
    errors = [p for sql, p in conn.statements if sql.startswith("UPDATE repository SET last_sync_error")]
    assert errors == [("repository not found or the token has no access to it", 1)]
    assert conn.statements[-1][1] == (4999, None)  # rate limit saved for the status page
