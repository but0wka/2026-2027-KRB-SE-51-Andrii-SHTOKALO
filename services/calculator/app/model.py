"""Plain data classes shared by the rules and the formulas (no database, no network)."""

from dataclasses import dataclass, field
from datetime import datetime


@dataclass(frozen=True)
class Commit:
    sha: str
    committed_at: datetime
    message: str


@dataclass
class Deployment:
    id: int
    deployed_at: datetime
    succeeded: bool  # the pipeline run succeeded or the release was published
    commits: list[Commit] = field(default_factory=list)
    tag: str | None = None
    # filled in by rules.classify()
    is_failure: bool = False
    failure_reason: str | None = None
    is_rework: bool = False


@dataclass(frozen=True)
class Incident:
    number: int
    created_at: datetime
