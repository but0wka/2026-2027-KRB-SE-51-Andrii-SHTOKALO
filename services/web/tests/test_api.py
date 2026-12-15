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
    assert response.json() == {"status": "fail", "database": "unreachable", "version": "dev"}


def test_metrics_are_exposed_in_prometheus_format(client):
    client.get("/health")
    response = client.get("/metrics")
    assert response.status_code == 200
    assert 'http_requests_total{method="GET",route="/health",status="503"}' in response.text


def test_metrics_expose_release_and_slo_latency_bucket(client):
    client.get("/health")
    text = client.get("/metrics").text
    # the CD smoke test and the Grafana dashboard read the running release from here
    assert 'dorameter_build_info{version="dev"} 1.0' in text
    # NFR-01: p95 <= 300 ms, so 0.3 s must be a bucket boundary
    assert 'http_request_duration_seconds_bucket{le="0.3",method="GET",route="/health"}' in text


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
