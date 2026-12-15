"""Pages and API over a fake database: what the user sees for stored metric snapshots."""

from contextlib import contextmanager
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app import main

T = datetime(2026, 12, 1, tzinfo=UTC)
REPO = {
    "id": 1,
    "full_name": "acme/shop",
    "mode": "workflow",
    "deploy_workflow": "deploy.yml",
    "last_synced_at": T,
    "last_sync_error": None,
    "default_branch": "main",
}
METRICS = [
    {"metric": "deployment_frequency", "value": 2.0},
    {"metric": "lead_time_median_hours", "value": 5.0},
    {"metric": "change_failure_rate", "value": 0.12},
    {"metric": "time_to_restore_median_hours", "value": 0.5},
]


class Result:
    def __init__(self, rows):
        self.rows = rows

    def fetchall(self):
        return [dict(r) for r in self.rows]

    def fetchone(self):
        return dict(self.rows[0]) if self.rows else None


class FakeConn:
    def __init__(self):
        self.writes = []

    def execute(self, sql, params=()):
        if sql == "SELECT 1":
            return Result([{"?column?": 1}])
        if sql.startswith(("INSERT", "UPDATE", "DELETE")):
            self.writes.append((sql, params))
            return Result([])
        if "FROM collector_state" in sql:
            return Result(
                [
                    {
                        "last_cycle_started": T,
                        "last_cycle_finished": T,
                        "rate_limit_remaining": 4321,
                        "rate_limit_reset": None,
                    }
                ]
            )
        if "FROM repository WHERE id" in sql:
            return Result([REPO] if params[0] == 1 else [])
        if "FROM repository" in sql:
            return Result([REPO])
        if "SELECT metric, value FROM metric_snapshot" in sql:
            return Result(METRICS)
        if "FROM metric_snapshot" in sql:  # CSV export
            return Result(
                [{"metric": "change_failure_rate", "period_start": T, "period_end": T, "value": 0.12, "computed_at": T}]
            )
        if "FROM deployment d" in sql:
            return Result([])
        raise AssertionError(f"unexpected query: {sql}")


@pytest.fixture
def db(monkeypatch):
    conn = FakeConn()

    @contextmanager
    def connection(timeout=None):
        yield conn

    monkeypatch.setattr(main.pool, "connection", connection)
    return conn


@pytest.fixture
def client():
    return TestClient(main.app)


def test_dashboard_shows_repository_and_overall_level(db, client):
    response = client.get("/?days=7")
    assert response.status_code == 200
    assert "acme/shop" in response.text
    assert "Medium" in response.text  # change failure rate 12 % is the weakest metric


def test_api_returns_latest_metrics(db, client):
    body = client.get("/api/repos?days=999").json()
    assert body["period_days"] == 30  # unknown period falls back to 30 days
    assert body["repositories"][0]["metrics"]["deployment_frequency"] == 2.0


def test_health_is_ok_when_database_answers(db, client):
    assert client.get("/health").json() == {"status": "ok", "version": "dev"}


def test_csv_export(db, client):
    response = client.get("/repos/1/export.csv")
    assert response.headers["content-type"].startswith("text/csv")
    assert 'filename="dora-acme-shop-30d.csv"' in response.headers["content-disposition"]
    assert response.text.splitlines()[1].startswith("acme/shop,change_failure_rate,")


def test_unknown_repository_is_404(db, client):
    assert client.get("/repos/42").status_code == 404


def test_valid_repository_is_inserted(db, client):
    data = {"full_name": "https://github.com/acme/api/", "mode": "release", "deploy_workflow": "deploy.yml"}
    response = client.post("/repos", data=data, follow_redirects=False)
    assert response.status_code == 303
    sql, params = db.writes[0]
    assert sql.startswith("INSERT INTO repository")
    assert params == ("acme/api", "release", "deploy.yml")


def test_rule_change_drops_collected_events(db, client):
    response = client.post("/repos/1/rules", data={"mode": "release"}, follow_redirects=False)
    assert response.status_code == 303
    deleted = [sql.split()[2] for sql, _ in db.writes if sql.startswith("DELETE")]
    assert deleted == ["deployment", "http_cache", "metric_snapshot", "incident"]


def test_status_page_shows_rate_limit(db, client):
    response = client.get("/status")
    assert response.status_code == 200
    assert "4321" in response.text


def test_repository_page_and_delete(db, client):
    page = client.get("/repos/1?days=90")
    assert page.status_code == 200
    assert "acme/shop" in page.text
    response = client.post("/repos/1/delete", follow_redirects=False)
    assert response.status_code == 303
    assert db.writes[-1] == ("DELETE FROM repository WHERE id = %s", (1,))
