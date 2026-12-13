ALTER TABLE tickets
    ADD COLUMN reply_status     text NOT NULL DEFAULT 'none'
                                CHECK (reply_status IN ('none', 'pending', 'sending', 'sent', 'failed')),
    ADD COLUMN reply_claim_id   uuid,
    ADD COLUMN reply_claimed_at timestamptz,
    ADD COLUMN reply_sent_at    timestamptz,
    ADD COLUMN reply_error      text;

ALTER TABLE tickets
    ADD CONSTRAINT tickets_reply_needs_approval CHECK (
        reply_status = 'none'
        OR (status IN ('auto_approved', 'approved') AND final_reply IS NOT NULL
            AND source = 'n8n')
    ),
    ADD CONSTRAINT tickets_reply_sending_has_claim CHECK (
        reply_status <> 'sending' OR (reply_claim_id IS NOT NULL AND reply_claimed_at IS NOT NULL)
    ),
    ADD CONSTRAINT tickets_reply_sent_has_time CHECK (
        reply_status <> 'sent' OR reply_sent_at IS NOT NULL
    ),
    ADD CONSTRAINT tickets_reply_failed_has_error CHECK (
        reply_status <> 'failed' OR reply_error IS NOT NULL
    );

CREATE INDEX tickets_reply_pending_idx ON tickets (decided_at, id) WHERE reply_status = 'pending';
CREATE INDEX tickets_reply_claim_idx ON tickets (reply_claim_id) WHERE reply_claim_id IS NOT NULL;
