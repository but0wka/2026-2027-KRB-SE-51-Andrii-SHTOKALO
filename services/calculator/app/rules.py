"""Classification of deployments according to ADR-001.

workflow mode
  failure: the deploy run failed; or a commit of the deployment was reverted by
           a deployment within the window; or an "incident" issue was opened
           within the window after it.
  rework:  the deployment contains a revert commit or a merge from hotfix/*.
release mode
  failure: a patch release (only PATCH grows) followed within the window;
           or an "incident" issue was opened within the window after it.
  rework:  the release itself is a patch release.
"""

import re
from datetime import timedelta

from .model import Deployment, Incident

REVERT_RE = re.compile(r"This reverts commit ([0-9a-f]{7,40})", re.IGNORECASE)
HOTFIX_RE = re.compile(r"\bhotfix/", re.IGNORECASE)
SEMVER_RE = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$")


def classify(mode: str, deployments: list[Deployment], incidents: list[Incident], window_days: int = 7) -> None:
    deployments.sort(key=lambda d: d.deployed_at)
    window = timedelta(days=window_days)
    for dep in deployments:
        dep.is_failure, dep.failure_reason, dep.is_rework = False, None, False
    if mode == "release":
        _classify_releases(deployments, window)
    else:
        _classify_workflow_runs(deployments, window)
    _apply_incidents(deployments, incidents, window)


def _mark_failure(dep: Deployment, reason: str) -> None:
    if not dep.is_failure:
        dep.is_failure, dep.failure_reason = True, reason


def _classify_workflow_runs(deployments: list[Deployment], window: timedelta) -> None:
    for i, dep in enumerate(deployments):
        if not dep.succeeded:
            _mark_failure(dep, "deploy workflow run failed")
        dep.is_rework = any(REVERT_RE.search(c.message) or HOTFIX_RE.search(c.message) for c in dep.commits)

        shas = [c.sha.lower() for c in dep.commits]
        for later in deployments[i + 1 :]:
            if later.deployed_at - dep.deployed_at > window:
                break
            for commit in later.commits:
                for match in REVERT_RE.finditer(commit.message):
                    ref = match.group(1).lower()
                    if any(sha.startswith(ref) for sha in shas):
                        _mark_failure(dep, f"reverted by {commit.sha[:7]}")


def _semver(tag: str | None) -> tuple[int, int, int] | None:
    match = SEMVER_RE.match(tag or "")
    return tuple(int(x) for x in match.groups()) if match else None


def _is_patch_bump(old: tuple | None, new: tuple | None) -> bool:
    return bool(old and new and old[:2] == new[:2] and new[2] > old[2])


def _classify_releases(deployments: list[Deployment], window: timedelta) -> None:
    for i, dep in enumerate(deployments):
        version = _semver(dep.tag)
        if i > 0:
            dep.is_rework = _is_patch_bump(_semver(deployments[i - 1].tag), version)
        if i + 1 < len(deployments):
            nxt = deployments[i + 1]
            if nxt.deployed_at - dep.deployed_at <= window and _is_patch_bump(version, _semver(nxt.tag)):
                _mark_failure(dep, f"patch release {nxt.tag} followed")


def _apply_incidents(deployments: list[Deployment], incidents: list[Incident], window: timedelta) -> None:
    for incident in incidents:
        candidates = [
            d for d in deployments if d.succeeded and d.deployed_at <= incident.created_at <= d.deployed_at + window
        ]
        if candidates:
            _mark_failure(candidates[-1], f"incident #{incident.number}")
