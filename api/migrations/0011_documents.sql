CREATE TABLE ticket_documents (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id         uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    position          smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
    filename          text NOT NULL CHECK (length(filename) BETWEEN 1 AND 255),
    sample_id         text CHECK (length(sample_id) <= 80),
    detected_type     text NOT NULL CHECK (detected_type IN ('pdf', 'png', 'jpeg', 'unknown')),
    size_bytes        integer NOT NULL CHECK (size_bytes BETWEEN 0 AND 5242880),
    sha256            text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    pages             smallint CHECK (pages BETWEEN 0 AND 9999),
    status            text NOT NULL DEFAULT 'pending' CHECK (status IN (
                          'pending', 'extracted', 'failed', 'unsupported', 'too_large')),
    method            text CHECK (method IN ('text_layer', 'vision', 'mixed')),
    document_type     text CHECK (document_type IN (
                          'invoice', 'receipt', 'return_label', 'photo', 'other')),
    error_type        text CHECK (error_type IN (
                          'unreadable_file', 'invalid_output', 'model_error', 'no_fields_read',
                          'vision_unavailable', 'file_missing')),
    injection_signals jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(injection_signals) = 'array'),
    created_at        timestamptz NOT NULL DEFAULT now(),
    extracted_at      timestamptz,

    UNIQUE (ticket_id, position),
    CHECK (status <> 'failed' OR error_type IS NOT NULL),
    CHECK (status = 'failed' OR error_type IS NULL),
    CHECK (status <> 'extracted' OR method IS NOT NULL),
    CHECK (status <> 'unsupported' OR detected_type = 'unknown')
);

CREATE TABLE document_fields (
    document_id     uuid NOT NULL REFERENCES ticket_documents (id) ON DELETE CASCADE,
    name            text NOT NULL CHECK (name IN (
                        'order_number', 'document_date', 'total_amount', 'currency',
                        'seller_name', 'line_items')),
    value           text NOT NULL CHECK (length(value) BETWEEN 1 AND 8000),
    source          text NOT NULL CHECK (source IN ('text_layer', 'vision', 'model')),
    page            smallint CHECK (page >= 1),
    verdict         text NOT NULL CHECK (verdict IN ('sure', 'unsure', 'not_checked')),
    reasons         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(reasons) = 'array'),
    confirmed_value text CHECK (length(confirmed_value) BETWEEN 1 AND 40),
    confirmed_by    text,
    confirmed_at    timestamptz,

    PRIMARY KEY (document_id, name),
    CHECK ((confirmed_at IS NULL) = (confirmed_by IS NULL)),
    CHECK ((confirmed_at IS NULL) = (confirmed_value IS NULL))
);

CREATE TABLE document_bytes (
    document_id uuid PRIMARY KEY REFERENCES ticket_documents (id) ON DELETE CASCADE,
    content     bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880),
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX document_bytes_created_idx ON document_bytes (created_at);

CREATE TABLE ticket_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id      uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    kind           text NOT NULL CHECK (kind IN (
                       'document_field_confirmed', 'document_field_corrected')),
    actor          text NOT NULL CHECK (length(actor) BETWEEN 1 AND 200),
    created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
    document_id    uuid REFERENCES ticket_documents (id) ON DELETE SET NULL,
    field          text NOT NULL CHECK (field IN (
                       'order_number', 'document_date', 'total_amount', 'currency',
                       'seller_name', 'line_items')),
    value          text NOT NULL CHECK (length(value) <= 8000),
    previous_value text NOT NULL CHECK (length(previous_value) <= 8000)
);

CREATE INDEX ticket_events_ticket_idx ON ticket_events (ticket_id, created_at);

ALTER TABLE agent_steps DROP CONSTRAINT agent_steps_step_check;
ALTER TABLE agent_steps ADD CONSTRAINT agent_steps_step_check CHECK (step IN (
    'read_documents', 'classify', 'lookup_order', 'search_policies', 'draft_reply',
    'compose_reply', 'policy_gate', 'human_approval', 'finalize'));

ALTER TABLE llm_calls DROP CONSTRAINT llm_calls_step_check;
ALTER TABLE llm_calls ADD CONSTRAINT llm_calls_step_check CHECK (step IN (
    'read_documents', 'classify', 'lookup_order', 'search_policies', 'draft_reply',
    'compose_reply', 'policy_gate', 'human_approval', 'finalize'));

ALTER TABLE llm_calls DROP CONSTRAINT llm_calls_purpose_check;
ALTER TABLE llm_calls ADD CONSTRAINT llm_calls_purpose_check CHECK (purpose IN (
    'classify', 'draft', 'judge', 'embed', 'document_extraction', 'other'));
