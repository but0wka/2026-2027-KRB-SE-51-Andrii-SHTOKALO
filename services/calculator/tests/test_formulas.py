"""Control set of deployments checked by hand (NFR-06). Run: python -m pytest"""

from datetime import datetime, timedelta, timezone

import pytest

from app.formulas import compute_all, percentile
from app.model import Commit, Deployment, Incident
from app.rules import classify

T0 = datetime(2026, 12, 1, tzinfo=timezone.utc)


def h(hours: float) -> datetime:
    return T0 + timedelta(hours=hours)


def commit(sha: str, at: float, message: str = "change") -> Commit:
    return Commit(sha, h(at), message)


def test_percentile_matches_percentile_cont():
    assert percentile([], 0.5) is None
    assert percentile([4.0], 0.9) == 4.0
    assert percentile([1, 2, 3, 4], 0.5) == 2.5
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9) == pytest.approx(9.1)


def test_workflow_mode_control_set():
    deps = [
        Deployment(1, h(10), True, [commit("aaa1111", 0), commit("bbb2222", 4)]),
        Deployment(2, h(30), False, [commit("ccc3333", 20)]),           # failed run
        Deployment(3, h(36), True, [commit("ccc3333", 20), commit("ddd4444", 33)]),
        Deployment(4, h(60), True, [commit("eee5555", 50, "Revert x\n\nThis reverts commit ddd4444.")]),
    ]
    classify("workflow", deps, [Incident(7, h(80))])

    assert [d.is_failure for d in deps] == [False, True, True, True]
    assert deps[1].failure_reason == "deploy workflow run failed"
    assert deps[2].failure_reason == "reverted by eee5555"
    assert deps[3].failure_reason == "incident #7"
    assert [d.is_rework for d in deps] == [False, False, False, True]

    m = compute_all(deps, T0, T0 + timedelta(days=10))
    assert m["deployments"] == 4
    assert m["deployment_frequency"] == pytest.approx(0.3)  # 3 successful / 10 days
    # lead times: 10, 6, 16, 3, 10 hours -> median 10
    assert m["lead_time_median_hours"] == 10
    assert m["change_failure_rate"] == 0.75                    # 3 of 4
    # restore: dep 2 -> none ok after it except 3 (failure) and 4 (failure) -> none
    assert m["time_to_restore_median_hours"] is None
    assert m["rework_rate"] == pytest.approx(1 / 3)


def test_restore_time_after_failed_run():
    deps = [
        Deployment(1, h(0), False, [commit("a", -1)]),
        Deployment(2, h(5), True, [commit("a", -1), commit("b", 4)]),
    ]
    classify("workflow", deps, [])
    m = compute_all(deps, T0 - timedelta(days=1), T0 + timedelta(days=1))
    assert m["change_failure_rate"] == 0.5
    assert m["time_to_restore_median_hours"] == 5


def test_release_mode_patch_release_marks_failure():
    deps = [
        Deployment(1, h(0), True, tag="v1.4.0"),
        Deployment(2, h(48), True, tag="v1.4.1"),      # patch 2 days later -> 1.4.0 failed
        Deployment(3, h(24 * 20), True, tag="v1.5.0"),
        Deployment(4, h(24 * 30), True, tag="v1.5.1"),  # patch 10 days later -> outside window
    ]
    classify("release", deps, [], window_days=7)
    assert [d.is_failure for d in deps] == [True, False, False, False]
    assert [d.is_rework for d in deps] == [False, True, False, True]
    m = compute_all(deps, T0, T0 + timedelta(days=40))
    assert m["change_failure_rate"] == 0.25
    assert m["time_to_restore_median_hours"] == 48
