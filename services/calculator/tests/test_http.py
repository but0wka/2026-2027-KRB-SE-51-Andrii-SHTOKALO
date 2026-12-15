"""Operational endpoints. The lifespan is not started, so the database is unreachable."""

from fastapi.testclient import TestClient

from app.main import app


def test_health_fails_without_database():
    response = TestClient(app).get("/health")
    assert response.status_code == 503
    assert response.json()["database"] == "unreachable"


def test_metrics_in_prometheus_format():
    response = TestClient(app).get("/metrics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert "# TYPE" in response.text
