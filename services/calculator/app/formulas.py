"""DORA metric formulas: pure functions over classified deployments (NFR-06).

All durations are returned in hours, rates as a fraction 0..1, frequency as
successful deployments per day. None means "not enough data in the period".
"""

import math
from datetime import datetime

from .model import Deployment

HOUR = 3600.0


def percentile(values: list[float], q: float) -> float | None:
    """Linear interpolation between closest ranks, same as SQL percentile_cont."""
    if not values:
        return None
    data = sorted(values)
    pos = (len(data) - 1) * q
    low, high = math.floor(pos), math.ceil(pos)
    return data[low] + (data[high] - data[low]) * (pos - low)


def _in_period(dep: Deployment, start: datetime, end: datetime) -> bool:
    return start <= dep.deployed_at < end


def deployment_frequency(deps: list[Deployment], start: datetime, end: datetime) -> float:
    days = (end - start).total_seconds() / 86400
    return sum(1 for d in deps if d.succeeded and _in_period(d, start, end)) / days


def lead_times(deps: list[Deployment], start: datetime, end: datetime) -> list[float]:
    """Hours from commit to the first successful deployment that shipped it."""
    first_shipped: dict[str, tuple[datetime, datetime]] = {}
    for dep in sorted(deps, key=lambda d: d.deployed_at):
        if not dep.succeeded:
            continue
        for commit in dep.commits:
            first_shipped.setdefault(commit.sha, (commit.committed_at, dep.deployed_at))
    return [
        (shipped - committed).total_seconds() / HOUR
        for committed, shipped in first_shipped.values()
        if start <= shipped < end
    ]


def change_failure_rate(deps: list[Deployment], start: datetime, end: datetime) -> float | None:
    period = [d for d in deps if _in_period(d, start, end)]
    return sum(not d.succeeded for d in period) / len(period) if period else None


def restore_times(deps: list[Deployment], start: datetime, end: datetime) -> list[float]:
    """Hours from a failed deployment to the next successful one that is not itself a failure."""
    ordered = sorted(deps, key=lambda d: d.deployed_at)
    result = []
    for i, dep in enumerate(ordered):
        if not dep.is_failure or not _in_period(dep, start, end):
            continue
        fix = next((d for d in ordered[i + 1 :] if d.succeeded and not d.is_failure), None)
        if fix:
            result.append((fix.deployed_at - dep.deployed_at).total_seconds() / HOUR)
    return result


def rework_rate(deps: list[Deployment], start: datetime, end: datetime) -> float | None:
    period = [d for d in deps if d.succeeded and _in_period(d, start, end)]
    return sum(d.is_rework for d in period) / len(period) if period else None


def compute_all(deps: list[Deployment], start: datetime, end: datetime) -> dict[str, float | None]:
    lt = lead_times(deps, start, end)
    rt = restore_times(deps, start, end)
    return {
        "deployments": float(sum(1 for d in deps if _in_period(d, start, end))),
        "deployment_frequency": deployment_frequency(deps, start, end),
        "lead_time_median_hours": percentile(lt, 0.5),
        "lead_time_p90_hours": percentile(lt, 0.9),
        "change_failure_rate": change_failure_rate(deps, start, end),
        "time_to_restore_median_hours": percentile(rt, 0.5),
        "rework_rate": rework_rate(deps, start, end),
    }
