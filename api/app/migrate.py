import logging
from pathlib import Path

import psycopg

from app.agent.checkpointer import setup_checkpoint_tables
from app.config import get_settings

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"

MIGRATION_LOCK_ID = 7_301_001
CONNECT_TIMEOUT_S = 10

CREATE_TRACKING_TABLE = """
CREATE TABLE IF NOT EXISTS schema_migrations (
    filename   text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
)
"""


def find_migration_files(directory: Path) -> list[Path]:
    return sorted(directory.glob("*.sql"))


def applied_migrations(conn: psycopg.Connection) -> set[str]:
    rows = conn.execute("SELECT filename FROM schema_migrations").fetchall()
    return {filename for (filename,) in rows}


def apply_migration(conn: psycopg.Connection, path: Path) -> None:
    with conn.transaction():
        conn.execute(path.read_bytes())
        conn.execute("INSERT INTO schema_migrations (filename) VALUES (%s)", (path.name,))


def run_migrations(database_url: str, directory: Path = MIGRATIONS_DIR) -> list[str]:
    newly_applied: list[str] = []
    with psycopg.connect(database_url, autocommit=True, connect_timeout=CONNECT_TIMEOUT_S) as conn:
        conn.execute("SET lock_timeout = '60s'")
        conn.execute("SELECT pg_advisory_lock(%s)", (MIGRATION_LOCK_ID,))
        try:
            conn.execute(CREATE_TRACKING_TABLE)
            already_applied = applied_migrations(conn)
            for path in find_migration_files(directory):
                if path.name in already_applied:
                    continue
                logger.info("Applying migration %s", path.name)
                apply_migration(conn, path)
                newly_applied.append(path.name)
            setup_checkpoint_tables(database_url)
        finally:
            conn.execute("SELECT pg_advisory_unlock(%s)", (MIGRATION_LOCK_ID,))
    return newly_applied


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    applied = run_migrations(get_settings().database_url)
    logger.info("Migrations complete: %d applied", len(applied))


if __name__ == "__main__":
    main()
