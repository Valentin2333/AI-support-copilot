CREATE TABLE tickets (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id       text NOT NULL UNIQUE CHECK (length(message_id) BETWEEN 1 AND 255),
    customer_email   text NOT NULL,
    customer_name    text,
    subject          text NOT NULL,
    body             text NOT NULL,
    source           text NOT NULL CHECK (source IN ('demo', 'n8n', 'test_form', 'eval')),
    received_at      timestamptz NOT NULL,

    status           text NOT NULL DEFAULT 'received' CHECK (status IN (
                         'received', 'processing', 'awaiting_approval', 'auto_approved',
                         'approved', 'rejected', 'failed')),

    category         text CHECK (category IN (
                         'order_status', 'refund', 'return', 'product_question',
                         'complaint', 'other')),
    confidence       double precision CHECK (confidence BETWEEN 0 AND 1),
    intent           text,
    order_number     text,
    order_snapshot   jsonb,
    citations        jsonb NOT NULL DEFAULT '[]',
    tool_calls       jsonb NOT NULL DEFAULT '[]',
    decision_summary text,
    draft_reply      text,
    final_reply      text,
    approval_required boolean,
    approval_reasons jsonb NOT NULL DEFAULT '[]',

    decision_action  text CHECK (decision_action IN ('auto', 'approve', 'edit', 'reject')),
    decided_by       text,
    decided_at       timestamptz,
    decision_note    text,
    error            text,

    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),

    CHECK (status <> 'failed' OR error IS NOT NULL),
    CHECK (status NOT IN ('auto_approved', 'approved') OR final_reply IS NOT NULL)
);

CREATE INDEX tickets_received_idx ON tickets (received_at DESC, id DESC);
CREATE INDEX tickets_status_received_idx ON tickets (status, received_at DESC, id DESC);
CREATE INDEX tickets_category_received_idx ON tickets (category, received_at DESC, id DESC);
CREATE INDEX tickets_awaiting_approval_idx ON tickets (received_at DESC, id DESC)
    WHERE status = 'awaiting_approval';
CREATE INDEX tickets_customer_email_idx ON tickets (lower(customer_email));
