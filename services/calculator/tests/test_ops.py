"""Operational helpers: JSON logs (12-Factor XI) and the Docker HEALTHCHECK probe."""

import json
import logging

from app import healthcheck
from app.logs import JsonFormatter, SkipHealthchecks


def record(message: str, level: int = logging.INFO) -> logging.LogRecord:
    return logging.LogRecord("test", level, __file__, 1, message, None, None)


def test_log_line_is_one_json_object():
    line = JsonFormatter("svc").format(record("started"))
    payload = json.loads(line)
    assert payload["service"] == "svc"
    assert payload["level"] == "INFO"
    assert payload["msg"] == "started"
    assert payload["ts"].endswith("+00:00")


def test_healthcheck_requests_are_not_logged():
    skip = SkipHealthchecks()
    assert not skip.filter(record('127.0.0.1 - "GET /health HTTP/1.1" 200'))
    assert skip.filter(record('127.0.0.1 - "GET / HTTP/1.1" 200'))


class FakeResponse:
    def __init__(self, status: int):
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_probe_exit_code_follows_health_endpoint(monkeypatch):
    urls = []

    def ok(url, timeout):
        urls.append(url)
        return FakeResponse(200)

    monkeypatch.setenv("PORT", "8123")
    monkeypatch.setattr(healthcheck.urllib.request, "urlopen", ok)
    assert healthcheck.main() == 0
    assert urls == ["http://127.0.0.1:8123/health"]

    def down(url, timeout):
        raise ConnectionRefusedError

    monkeypatch.setattr(healthcheck.urllib.request, "urlopen", down)
    assert healthcheck.main() == 1
