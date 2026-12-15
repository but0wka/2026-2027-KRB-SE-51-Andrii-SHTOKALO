"""GitHub client: headers, rate limit, pagination. The network is replaced by httpx.MockTransport."""

from datetime import UTC, datetime

import httpx

from app.github import API_URL, GitHubClient


def make_client(handler, token: str = "t0ken") -> GitHubClient:
    gh = GitHubClient(token)
    headers = dict(gh._http.headers)
    gh._http.close()
    gh._http = httpx.Client(base_url=API_URL, headers=headers, transport=httpx.MockTransport(handler))
    return gh


def test_token_and_api_version_are_sent():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(request.headers)
        return httpx.Response(200, json={})

    make_client(handler).get("/repos/o/r")
    assert seen["authorization"] == "Bearer t0ken"
    assert seen["x-github-api-version"] == "2022-11-28"
    assert "if-none-match" not in seen


def test_anonymous_client_has_no_authorization_header():
    gh = GitHubClient("")
    assert "Authorization" not in gh._http.headers
    gh.close()


def test_etag_is_sent_and_rate_limit_is_remembered():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["if-none-match"] == '"abc"'
        return httpx.Response(304, headers={"X-RateLimit-Remaining": "4321", "X-RateLimit-Reset": "1797120000"})

    gh = make_client(handler)
    response = gh.get("/repos/o/r/releases", etag='"abc"')
    assert response.status_code == 304
    assert gh.rate_limit_remaining == 4321
    assert gh.rate_limit_reset == datetime(2026, 12, 13, tzinfo=UTC)


def test_pages_follow_link_header_and_stop_at_max_pages():
    def handler(request: httpx.Request) -> httpx.Response:
        page = int(request.url.params.get("page", "1"))
        link = f'<{API_URL}/items?page={page + 1}>; rel="next"'
        return httpx.Response(200, json={"items": [page * 10, page * 10 + 1]}, headers={"Link": link})

    gh = make_client(handler)
    first = gh.get("/items")
    assert list(gh.pages(first, "items", max_pages=3)) == [10, 11, 20, 21, 30, 31]


def test_pages_of_a_plain_list_without_next_link():
    gh = make_client(lambda request: httpx.Response(200, json=[{"id": 1}, {"id": 2}]))
    assert [item["id"] for item in gh.pages(gh.get("/repos/o/r/issues"))] == [1, 2]
