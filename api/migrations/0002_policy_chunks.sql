CREATE TABLE policy_documents (
    slug         text PRIMARY KEY,
    title        text NOT NULL,
    source_path  text NOT NULL,
    content_hash text NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE policy_chunks (
    id              text NOT NULL,
    embedding_model text NOT NULL,
    doc_slug        text NOT NULL REFERENCES policy_documents (slug) ON DELETE CASCADE,
    position        integer NOT NULL CHECK (position > 0),
    heading_path    text NOT NULL,
    content         text NOT NULL,
    content_hash    text NOT NULL,
    embedding       vector NOT NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (id, embedding_model)
);

