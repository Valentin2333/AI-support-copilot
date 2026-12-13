CREATE TABLE llm_calls (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id         uuid REFERENCES tickets (id) ON DELETE SET NULL,
    purpose           text NOT NULL CHECK (purpose IN ('classify', 'draft', 'judge', 'embed', 'other')),
    model_requested   text NOT NULL,
    model_used        text,
    provider          text,

    prompt_tokens     integer CHECK (prompt_tokens >= 0),
    completion_tokens integer CHECK (completion_tokens >= 0),
    total_tokens      integer CHECK (total_tokens >= 0),
    tokens_estimated  boolean NOT NULL DEFAULT false,
    cost_usd          numeric(14, 8) CHECK (cost_usd >= 0),
    cost_source       text CHECK (cost_source IN ('provider', 'price_map', 'mock')),

    latency_ms        integer NOT NULL CHECK (latency_ms >= 0),
    status            text NOT NULL CHECK (status IN ('ok', 'error', 'timeout')),
    error_type        text CHECK (length(error_type) <= 100),
    attempt           smallint NOT NULL DEFAULT 1 CHECK (attempt >= 1),
    fallback_used     boolean NOT NULL DEFAULT false,
    is_mock           boolean NOT NULL DEFAULT false,
    created_at        timestamptz NOT NULL DEFAULT now(),

    CHECK ((status = 'ok') = (error_type IS NULL)),
    CHECK ((cost_usd IS NULL) = (cost_source IS NULL))
);

CREATE INDEX llm_calls_created_idx ON llm_calls (created_at);
CREATE INDEX llm_calls_ticket_idx ON llm_calls (ticket_id) WHERE ticket_id IS NOT NULL;
