"""Minimal GitHub REST API client with conditional requests (ETag)."""

import logging
import ssl
from collections.abc import Iterator
from datetime import datetime, timezone

import httpx
from prometheus_client import Counter, Gauge

log = logging.getLogger(__name__)

API_URL = "https://api.github.com"

REQUESTS = Counter("dora_collector_github_requests_total", "GitHub API requests", ["status"])
RATE_LIMIT_REMAINING = Gauge("dora_collector_github_rate_limit_remaining", "X-RateLimit-Remaining")


class GitHubClient:
    def __init__(self, token: str, timeout: float = 20.0) -> None:
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "dora-meter-collector",
        }
        if token:
            headers["Authorization"] = f"Bearer {token}"
        else:
            log.warning("GITHUB_TOKEN is empty: anonymous access is limited to 60 requests per hour")
        # The system trust store of the image (ca-certificates) is used, not a bundled one.
        self._http = httpx.Client(
            base_url=API_URL,
            headers=headers,
            timeout=timeout,
            verify=ssl.create_default_context(),
            follow_redirects=True,
        )
        self.rate_limit_remaining: int | None = None
        self.rate_limit_reset: datetime | None = None

    def close(self) -> None:
        self._http.close()

    def get(self, url: str, params: dict | None = None, etag: str | None = None) -> httpx.Response:
        headers = {"If-None-Match": etag} if etag else {}
        response = self._http.get(url, params=params, headers=headers)
        REQUESTS.labels(status=str(response.status_code)).inc()
        remaining = response.headers.get("X-RateLimit-Remaining")
        if remaining is not None:
            self.rate_limit_remaining = int(remaining)
            RATE_LIMIT_REMAINING.set(self.rate_limit_remaining)
        reset = response.headers.get("X-RateLimit-Reset")
        if reset is not None:
            self.rate_limit_reset = datetime.fromtimestamp(int(reset), timezone.utc)
        return response

    def pages(self, first: httpx.Response, key: str | None = None, max_pages: int = 10) -> Iterator[dict]:
        """Yield items of a list endpoint, following Link: rel="next"."""
        response = first
        for page in range(1, max_pages + 1):
            data = response.json()
            yield from (data[key] if key else data)
            next_url = response.links.get("next", {}).get("url")
            if not next_url or page == max_pages:
                return
            response = self.get(next_url)
            response.raise_for_status()
