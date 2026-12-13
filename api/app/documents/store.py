from collections.abc import Sequence
from typing import Protocol
from uuid import UUID

from psycopg_pool import AsyncConnectionPool

from app.documents import repository
from app.documents.extraction import ExtractionResult
from app.documents.models import DocumentRecord
from app.documents.repository import StoredDocument

POOL_TIMEOUT_SECONDS = 5.0


class DocumentStore(Protocol):
    async def load(self, ticket_id: str) -> list[StoredDocument]: ...

    async def save_extraction(self, document_id: UUID, result: ExtractionResult) -> None: ...

    async def save_verdicts(self, documents: Sequence[DocumentRecord]) -> None: ...


class PostgresDocumentStore:
    def __init__(self, pool: AsyncConnectionPool) -> None:
        self.pool = pool

    async def load(self, ticket_id: str) -> list[StoredDocument]:
        async with self.pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            return await repository.load_documents(conn, UUID(ticket_id))

    async def save_extraction(self, document_id: UUID, result: ExtractionResult) -> None:
        async with self.pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            await repository.save_extraction(conn, document_id, result)

    async def save_verdicts(self, documents: Sequence[DocumentRecord]) -> None:
        async with self.pool.connection(timeout=POOL_TIMEOUT_SECONDS) as conn:
            await repository.save_verdicts(conn, documents)
