ALTER TABLE tickets
    ADD COLUMN failure_reason text CHECK (failure_reason IN ('llm_budget'));

ALTER TABLE tickets
    ADD CONSTRAINT tickets_failure_reason_only_when_failed CHECK (
        failure_reason IS NULL OR status = 'failed'
    );
