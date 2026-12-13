CREATE TABLE agent_runs (
    id          uuid PRIMARY KEY,
    ticket_id   uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    kind        text NOT NULL CHECK (kind IN ('process', 'reprocess', 'resume')),
    status      text NOT NULL CHECK (status IN (
                    'running', 'awaiting_approval', 'auto_approved', 'approved', 'rejected',
                    'failed', 'cancelled')),
    error_type  text CHECK (length(error_type) <= 100),
    started_at  timestamptz NOT NULL,
    duration_ms integer CHECK (duration_ms >= 0),

    CHECK ((status = 'running') = (duration_ms IS NULL)),
    CHECK (status = 'failed' OR error_type IS NULL)
);

CREATE INDEX agent_runs_ticket_idx ON agent_runs (ticket_id, started_at);

CREATE TABLE agent_steps (
    run_id      uuid NOT NULL REFERENCES agent_runs (id) ON DELETE CASCADE,
    seq         smallint NOT NULL CHECK (seq >= 0),
    step        text NOT NULL CHECK (step IN (
                    'classify', 'lookup_order', 'search_policies', 'draft_reply',
                    'compose_reply', 'policy_gate', 'human_approval', 'finalize')),
    started_at  timestamptz NOT NULL,
    duration_ms integer CHECK (duration_ms >= 0),
    status      text NOT NULL CHECK (status IN ('running', 'ok', 'error', 'interrupted')),
    error_type  text CHECK (length(error_type) <= 100),
    tool_calls  jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(tool_calls) = 'array'),

    PRIMARY KEY (run_id, seq),
    CHECK ((status = 'running') = (duration_ms IS NULL)),
    CHECK ((status = 'error') = (error_type IS NOT NULL))
);

ALTER TABLE llm_calls
    ADD COLUMN run_id uuid REFERENCES agent_runs (id) ON DELETE SET NULL,
    ADD COLUMN step text CHECK (step IN (
        'classify', 'lookup_order', 'search_policies', 'draft_reply',
        'compose_reply', 'policy_gate', 'human_approval', 'finalize'));

CREATE INDEX llm_calls_run_idx ON llm_calls (run_id) WHERE run_id IS NOT NULL;
