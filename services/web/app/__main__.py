"""Entry point: python -m app

uvicorn handles SIGTERM itself: it stops accepting connections, finishes the
requests in flight and runs the lifespan shutdown (12-Factor IX).
"""

import os

import uvicorn

from .logs import setup_logging


def main() -> None:
    setup_logging("web")
    uvicorn.run(
        "app.main:app",
        # inside a container the server must listen on all interfaces
        host="0.0.0.0",  # noqa: S104
        port=int(os.environ.get("PORT", "8000")),
        log_config=None,
        access_log=True,
        timeout_graceful_shutdown=15,
        # Behind Caddy (TLS on the server) links must keep the https scheme,
        # so uvicorn takes X-Forwarded-Proto from the proxy. The port of the
        # service is not published, only the proxy on the Docker network
        # can reach it.
        proxy_headers=True,
        forwarded_allow_ips=os.environ.get("FORWARDED_ALLOW_IPS", "*"),
    )


if __name__ == "__main__":
    main()
