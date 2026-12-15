-- DORA Meter database schema (PostgreSQL 16, see ADR-002).
-- Runs once, when the pgdata volume is empty (docker-entrypoint-initdb.d).

-- Repositories added by users and their deployment rule (ADR-001).
CREATE TABLE repository (
    id               BIGSERIAL PRIMARY KEY,
    full_name        TEXT        NOT NULL UNIQUE
                     CHECK (full_name ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
    mode             TEXT        NOT NULL DEFAULT 'workflow'
                     CHECK (mode IN ('workflow', 'release')),
    deploy_workflow  TEXT        NOT NULL DEFAULT 'deploy.yml',
    default_branch   TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_synced_at   TIMESTAMPTZ,
    last_sync_error  TEXT
);

-- Raw deployment events written by the collector.
-- is_failure / failure_reason / is_rework are filled in by the calculator.
CREATE TABLE deployment (
    id              BIGSERIAL PRIMARY KEY,
    repo_id         BIGINT      NOT NULL REFERENCES repository (id) ON DELETE CASCADE,
    source          TEXT        NOT NULL CHECK (source IN ('workflow_run', 'release')),
    external_id     BIGINT      NOT NULL,
    sha             TEXT        NOT NULL,
    tag             TEXT,
    deployed_at     TIMESTAMPTZ NOT NULL,
    conclusion      TEXT        NOT NULL,
    url             TEXT,
    commits_loaded  BOOLEAN     NOT NULL DEFAULT false,
    is_failure      BOOLEAN,
    failure_reason  TEXT,
    is_rework       BOOLEAN,
    UNIQUE (repo_id, source, external_id)
);
CREATE INDEX deployment_repo_time_idx ON deployment (repo_id, deployed_at);

CREATE TABLE git_commit (
    repo_id       BIGINT      NOT NULL REFERENCES repository (id) ON DELETE CASCADE,
    sha           TEXT        NOT NULL,
    committed_at  TIMESTAMPTZ NOT NULL,
    message       TEXT        NOT NULL,
    PRIMARY KEY (repo_id, sha)
);

-- Commits that went out with a deployment (base...head of the compare API).
CREATE TABLE deployment_commit (
    deployment_id  BIGINT NOT NULL REFERENCES deployment (id) ON DELETE CASCADE,
    repo_id        BIGINT NOT NULL,
    sha            TEXT   NOT NULL,
    PRIMARY KEY (deployment_id, sha),
    FOREIGN KEY (repo_id, sha) REFERENCES git_commit (repo_id, sha) ON DELETE CASCADE
);

-- Issues labelled "incident" (ADR-001, failure signal).
CREATE TABLE incident (
    repo_id     BIGINT      NOT NULL REFERENCES repository (id) ON DELETE CASCADE,
    number      INTEGER     NOT NULL,
    title       TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL,
    closed_at   TIMESTAMPTZ,
    PRIMARY KEY (repo_id, number)
);

-- ETags of GitHub API resources for conditional requests (NFR-05).
CREATE TABLE http_cache (
    repo_id  BIGINT NOT NULL REFERENCES repository (id) ON DELETE CASCADE,
    url      TEXT   NOT NULL,
    etag     TEXT   NOT NULL,
    PRIMARY KEY (repo_id, url)
);

-- Daily metric snapshots written by the calculator (ADR-002).
CREATE TABLE metric_snapshot (
    repo_id       BIGINT           NOT NULL REFERENCES repository (id) ON DELETE CASCADE,
    metric        TEXT             NOT NULL,
    period_days   INTEGER          NOT NULL,
    period_start  TIMESTAMPTZ      NOT NULL,
    period_end    TIMESTAMPTZ      NOT NULL,
    value         DOUBLE PRECISION,
    computed_at   TIMESTAMPTZ      NOT NULL DEFAULT now(),
    PRIMARY KEY (repo_id, metric, period_start, period_end)
);
CREATE INDEX metric_snapshot_lookup_idx ON metric_snapshot (repo_id, metric, period_start);

-- Single-row state of the collector (US-15).
CREATE TABLE collector_state (
    id                    SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    last_cycle_started    TIMESTAMPTZ,
    last_cycle_finished   TIMESTAMPTZ,
    rate_limit_remaining  INTEGER,
    rate_limit_reset      TIMESTAMPTZ
);
INSERT INTO collector_state (id) VALUES (1);
