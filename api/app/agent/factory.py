from psycopg_pool import AsyncConnectionPool

from app.agent.checkpointer import postgres_checkpointer
from app.agent.graph import TicketAgent
from app.agent.nodes import AgentDeps
from app.config import Settings
from app.documents.store import PostgresDocumentStore
from app.llm.chat import ChatClient
from app.orders.provider import OrdersProvider
from app.rag.search import PolicyHit, search_policies


def create_ticket_agent(
    pool: AsyncConnectionPool, settings: Settings, orders: OrdersProvider
) -> TicketAgent:
    async def search(query: str, k: int) -> list[PolicyHit]:
        return await search_policies(pool, query, k, settings=settings)

    deps = AgentDeps(
        chat=ChatClient(settings),
        orders=orders,
        search_policies=search,
        auto_approve_threshold=settings.auto_approve_threshold,
        documents=PostgresDocumentStore(pool),
        document_chat=ChatClient(vision_settings(settings)),
    )
    return TicketAgent(deps, postgres_checkpointer(pool))


def vision_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "llm_model": settings.vision_model or settings.llm_model,
            "llm_fallback_model": None,
        }
    )
