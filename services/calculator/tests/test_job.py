"""Calculation run against a fake database: rows in, classification and snapshots out."""

from datetime import UTC, datetime, timedelta

from app.config import Settings, load_settings
from app.job import recalculate_repository

NOW = datetime.now(UTC)


class FakeCursor:
    def __init__(self, conn):
        self.conn = conn

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def executemany(self, sql, rows):
        self.conn.batches.append((sql, list(rows)))


class FakeConn:
    def __init__(self, tables):
        self.tables = tables
        self.batches = []

    def execute(self, sql, params=()):
        for marker, rows in self.tables.items():
            if marker in sql:
                return iter(rows)
        raise AssertionError(f"unexpected query: {sql}")

    def cursor(self):
        return FakeCursor(self)


def test_recalculate_marks_failures_and_stores_snapshots():
    conn = FakeConn(
        {
            "FROM deployment_commit": [
                {"deployment_id": 1, "sha": "a1", "committed_at": NOW - timedelta(hours=30), "message": "feat"},
                {"deployment_id": 2, "sha": "b2", "committed_at": NOW - timedelta(hours=10), "message": "fix"},
            ],
            "FROM deployment WHERE": [
                {"id": 1, "deployed_at": NOW - timedelta(hours=26), "conclusion": "failure", "tag": None},
                {"id": 2, "deployed_at": NOW - timedelta(hours=6), "conclusion": "success", "tag": None},
            ],
            "FROM incident": [],
        }
    )
    settings = Settings(interval_seconds=60, failure_window_days=7, periods=(7, 30))

    recalculate_repository(conn, {"id": 5, "full_name": "acme/shop", "mode": "workflow"}, settings)

    (update_sql, updates), (insert_sql, snapshots) = conn.batches
    assert update_sql.startswith("UPDATE deployment")
    assert updates == [(True, "deploy workflow run failed", False, 1), (False, None, False, 2)]
    assert insert_sql.startswith("INSERT INTO metric_snapshot")
    by_key = {(metric, days): value for _, metric, days, _, _, value in snapshots}
    assert by_key[("change_failure_rate", 7)] == 0.5
    assert by_key[("time_to_restore_median_hours", 30)] == 20
    assert {days for (_, days) in by_key} == {7, 30}


def test_settings_from_environment(monkeypatch):
    monkeypatch.setenv("METRIC_PERIODS_DAYS", "7, 30,")
    monkeypatch.setenv("FAILURE_WINDOW_DAYS", "3")
    settings = load_settings()
    assert settings.periods == (7, 30)
    assert settings.failure_window_days == 3
    assert settings.interval_seconds == 60
