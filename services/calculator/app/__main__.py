"""Entry point: python -m app

uvicorn handles SIGTERM itself: it stops accepting connections, finishes the
requests in flight and runs the lifespan shutdown (12-Factor IX).
"""

import os

import uvicorn

from .logs import setup_logging


def main() -> None:
    setup_logging("calculator")
    uvicorn.run(
        "app.main:app",
        # inside a container the server must listen on all interfaces
        host="0.0.0.0",  # noqa: S104
        port=int(os.environ.get("PORT", "8000")),
        log_config=None,
        access_log=False,
        timeout_graceful_shutdown=15,
    )


if __name__ == "__main__":
    main()
