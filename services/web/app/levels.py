"""DORA performance levels (US-10).

Thresholds follow the clusters of the State of DevOps reports and are kept in
one place so they can be changed without touching the templates.
Each tuple is (Elite, High, Medium) bound; anything worse is Low.
"""

LEVELS = ("Elite", "High", "Medium", "Low")

THRESHOLDS = {
    # successful deployments per day, higher is better
    "deployment_frequency": (1.0, 1 / 7, 1 / 30),
    # hours, lower is better
    "lead_time_median_hours": (24, 24 * 7, 24 * 30),
    # fraction, lower is better
    "change_failure_rate": (0.05, 0.10, 0.15),
    # hours, lower is better
    "time_to_restore_median_hours": (1, 24, 24 * 7),
}


def metric_level(metric: str, value: float | None) -> str | None:
    if value is None or metric not in THRESHOLDS:
        return None
    bounds = THRESHOLDS[metric]
    higher_is_better = metric == "deployment_frequency"
    for level, bound in zip(LEVELS, bounds, strict=False):  # LEVELS has one more item: "Low"
        if (value >= bound) if higher_is_better else (value <= bound):
            return level
    return "Low"


def overall_level(metrics: dict[str, float | None]) -> str | None:
    """The team is as good as its weakest key metric."""
    levels = [metric_level(m, metrics.get(m)) for m in THRESHOLDS]
    levels = [lvl for lvl in levels if lvl]
    if not levels:
        return None
    return max(levels, key=LEVELS.index)
