ALTER TABLE test_form_runs ALTER COLUMN ticket_id DROP NOT NULL;

ALTER TABLE test_form_runs DROP CONSTRAINT test_form_runs_ticket_id_fkey;
ALTER TABLE test_form_runs
    ADD CONSTRAINT test_form_runs_ticket_id_fkey
    FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE SET NULL;
