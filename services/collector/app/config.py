"""Collector settings, read from environment variables only (12-Factor III)."""

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    value = os.environ.get(name, "").strip()
    return int(value) if value else default


@dataclass(frozen=True)
class Settings:
    github_token: str
    interval_minutes: int
    history_days: int
    max_pages: int
    max_deployments_per_cycle: int


def load_settings() -> Settings:
    return Settings(
        github_token=os.environ.get("GITHUB_TOKEN", "").strip(),
        interval_minutes=_int("COLLECT_INTERVAL_MINUTES", 10),
        history_days=_int("HISTORY_DAYS", 90),
        max_pages=_int("GITHUB_MAX_PAGES", 10),
        max_deployments_per_cycle=_int("MAX_DEPLOYMENTS_PER_CYCLE", 50),
    )
