"""PostgreSQL connection pool.

Connection parameters come only from the standard libpq environment variables
PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD (12-Factor III: config in
the environment), so there is no connection string in the code.
"""

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def make_pool(max_size: int = 4) -> ConnectionPool:
    return ConnectionPool(
        conninfo="",
        min_size=1,
        max_size=max_size,
        open=False,
        kwargs={"row_factory": dict_row, "application_name": "dorameter-calculator"},
    )


def ping(pool: ConnectionPool) -> bool:
    try:
        with pool.connection(timeout=2) as conn:
            conn.execute("SELECT 1")
        return True
    except Exception:
        return False
