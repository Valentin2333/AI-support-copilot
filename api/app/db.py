from psycopg_pool import AsyncConnectionPool

CONNECT_TIMEOUT_SECONDS = 5


def create_pool(database_url: str) -> AsyncConnectionPool:
    return AsyncConnectionPool(
        conninfo=database_url,
        min_size=1,
        max_size=10,
        open=False,
        check=AsyncConnectionPool.check_connection,
        kwargs={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
