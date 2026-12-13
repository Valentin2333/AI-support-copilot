CREATE TABLE weekly_reports (
    week_start     date PRIMARY KEY CHECK (extract(isodow FROM week_start) = 1),
    generated_at   timestamptz NOT NULL,
    is_complete    boolean NOT NULL,
    report_version smallint NOT NULL CHECK (report_version >= 1),
    metrics        jsonb NOT NULL,
    markdown       text NOT NULL
);
