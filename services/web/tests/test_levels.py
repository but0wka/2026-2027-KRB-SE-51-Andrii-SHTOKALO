"""DORA performance levels (US-10)."""

import pytest

from app.levels import metric_level, overall_level


@pytest.mark.parametrize(
    ("metric", "value", "expected"),
    [
        ("deployment_frequency", 2.0, "Elite"),  # several deployments per day
        ("deployment_frequency", 0.2, "High"),  # about once a week
        ("deployment_frequency", 0.01, "Low"),
        ("lead_time_median_hours", 3, "Elite"),
        ("lead_time_median_hours", 24 * 10, "Medium"),
        ("change_failure_rate", 0.10, "High"),  # bound belongs to the better level
        ("change_failure_rate", 0.40, "Low"),
        ("time_to_restore_median_hours", 0.5, "Elite"),
        ("time_to_restore_median_hours", 24 * 30, "Low"),
    ],
)
def test_metric_level(metric, value, expected):
    assert metric_level(metric, value) == expected


def test_unknown_metric_or_missing_value_has_no_level():
    assert metric_level("rework_rate", 0.1) is None
    assert metric_level("change_failure_rate", None) is None


def test_overall_level_is_the_weakest_metric():
    metrics = {"deployment_frequency": 3.0, "lead_time_median_hours": 2, "change_failure_rate": 0.12}
    assert overall_level(metrics) == "Medium"
    assert overall_level({}) is None
