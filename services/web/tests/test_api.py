"""HTTP endpoints that must work even when PostgreSQL is not reachable."""

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client():
    # The lifespan (database pool) is not started: the database is "down".
    return TestClient(app)


def test_health_reports_unreachable_database(client):
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json() == {"status": "fail", "database": "unreachable"}


def test_metrics_are_exposed_in_prometheus_format(client):
    client.get("/health")
    response = client.get("/metrics")
    assert response.status_code == 200
    assert 'http_requests_total{method="GET",route="/health",status="503"}' in response.text


@pytest.mark.parametrize("full_name", ["not-a-repo", "acme/shop; DROP TABLE repository", "../etc/passwd"])
def test_invalid_repository_name_is_rejected_before_the_database(client, full_name):
    response = client.post("/repos", data={"full_name": full_name}, follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"].startswith("/?error=")


def test_invalid_deploy_workflow_is_rejected(client):
    data = {"full_name": "acme/shop", "mode": "workflow", "deploy_workflow": "deploy.sh"}
    response = client.post("/repos", data=data, follow_redirects=False)
    assert response.status_code == 303
    assert "error=" in response.headers["location"]
