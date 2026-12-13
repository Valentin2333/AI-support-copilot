CREATE TABLE test_form_runs (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id  uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX test_form_runs_started_idx ON test_form_runs (started_at);

ALTER TABLE tickets
    ADD COLUMN reply_retried_by text,
    ADD COLUMN reply_retried_at timestamptz;

ALTER TABLE tickets
    ADD COLUMN reprocessed_by text,
    ADD COLUMN reprocessed_at timestamptz;
