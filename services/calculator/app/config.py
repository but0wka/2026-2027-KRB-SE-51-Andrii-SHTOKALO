"""Calculator settings, read from environment variables only (12-Factor III)."""

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    value = os.environ.get(name, "").strip()
    return int(value) if value else default


@dataclass(frozen=True)
class Settings:
    interval_seconds: int
    failure_window_days: int
    periods: tuple[int, ...]


def load_settings() -> Settings:
    periods = os.environ.get("METRIC_PERIODS_DAYS", "7,30,90")
    return Settings(
        interval_seconds=_int("CALC_INTERVAL_SECONDS", 60),
        failure_window_days=_int("FAILURE_WINDOW_DAYS", 7),
        periods=tuple(int(p) for p in periods.split(",") if p.strip()),
    )
