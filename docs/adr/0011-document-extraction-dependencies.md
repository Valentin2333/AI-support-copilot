# ADR 0011: Reading attachments with pypdfium2 and Pillow

- Status: accepted
- Date: 2026-12-13

## Context

Customers attach invoices, receipts and photos to their emails. The agent should read the few facts that matter (document type, order number, date, total, currency, seller, line items), check them against the order, and let a person confirm anything it is not sure of ([design](../design/document-extraction.md)). The files are untrusted: any of them may be malformed, huge, or written to steer the model.

The backend has no library that opens PDFs or images. Two jobs need one:

- **PDF:** count the pages before doing anything else (at most 3), take the text layer where a page has one, and render the pages that have none to an image for the vision model.
- **Images (and rendered pages):** check the pixel count before decoding (at most 40 megapixels), apply the EXIF orientation, shrink the long edge to 1568 px, and re-encode as JPEG without metadata, so the model sees an upright, bounded image and no EXIF text reaches it.

Constraints: the Docker image is `python:3.12-slim` and should stay free of system packages; CI and tests must run in mock mode with no key; CLAUDE.md asks for a recorded reason for every new dependency.

## Decision

Add two dependencies, pinned in `api/pyproject.toml` and `api/uv.lock`:

- **pypdfium2 5.15.2**, Python bindings for PDFium (the PDF engine in Chrome). It ships self-contained wheels for manylinux x86_64 and aarch64, Windows and macOS, opens a document from bytes, gives the page count without rendering, extracts each page's text and renders a page to a bitmap. License: BSD-3-Clause and Apache-2.0, plus the licenses of the libraries bundled in its wheels.
- **Pillow 13.0.0**, for image work: magic-byte-checked opening, `DecompressionBombError` as a hard limit, `ImageOps.exif_transpose`, `thumbnail` and JPEG encoding. It also turns pypdfium2's rendered pages into JPEG. License: MIT-CMU.

Both install from wheels in the slim image with no `apt-get` (checked: `docker compose build api`, then inside the image pypdfium2 5.15.2 with PDFium 159.0.8149.0 read the sample invoice's text layer and Pillow 13.0.0 re-encoded the sample receipt). pypdfium2 has no `py.typed` marker, so mypy ignores its missing imports (`api/pyproject.toml`, `evals/mypy.ini`).

The text layer is read first. Only pages without one (fewer than 40 non-space characters) are rendered and sent to the vision model through the same LiteLLM/OpenRouter client as every other call (`VISION_MODEL`, default `LLM_MODEL`), logged in `llm_calls` with purpose `document_extraction`.

## Alternatives considered

- **Tesseract OCR (pytesseract) before a text model.** Rejected: it needs the `tesseract-ocr` system package and language data in the image (tens of MB and an `apt-get` layer), its output on phone photos of receipts (skew, blur, glare) is poor without preprocessing we would have to tune, and the text it produces would still have to be turned into fields by a model. A vision model reads layout (which number is the total) that plain OCR text loses. Tesseract would also be a second reading path to test and keep in sync with the vision path.
- **Sending the raw PDF to the model.** Some providers accept PDF input. Rejected: support differs between OpenRouter models and LiteLLM providers, so switching models could silently break reading; we could not enforce the page limit or see the cost before the call (a provider may render every page as images at its own resolution); the hidden-text attack (white 6 pt text) would reach the model unseen by us, whereas reading the text layer ourselves lets the injection detector run on exactly the text the model receives; and in mock mode there would be nothing deterministic to test against.
- **pypdf (pure Python).** No binary dependency and good text extraction, but it cannot render a page to an image, so scanned PDFs would need a second library anyway.
- **PyMuPDF.** Fast and complete, but AGPL-3.0 (or a commercial license), which does not suit a project others may copy.
- **pdf2image / Poppler.** Needs the `poppler-utils` system package and runs a subprocess per document.

## Consequences

- The image grows by the two wheels (the manylinux x86_64 wheels in the lock file are about 4.0 MB for pypdfium2, which bundles PDFium, and 7.1 MB for Pillow). No system packages.
- PDFium is C++ code parsing untrusted files. We keep it current with the lock file, open only files whose magic bytes say PDF, read at most 3 pages, cap the file at 5 MiB, and parse in a worker thread so a slow file does not block the event loop. A crash in PDFium would take the API process down; Docker restarts it, and the ticket left in `processing` is reset by hand as after any hard kill (see the intake runbook).
- The 40 MP limit is checked on the image header, before Pillow decodes any pixels; Pillow's own decompression-bomb error (at a higher limit) is also treated as too large. A rendered PDF page is scaled to at most 1568 px before rendering, so it cannot grow past that.
- A scanned PDF or a photo costs one vision call per document (pages are sent together). The daily budget is checked before it, as for every real call.
- Mock mode needs no library behaviour from the model side: extraction answers come from `api/seed/documents/mock_fixtures.json` (by file hash) or a deterministic parser of the text layer, so tests and CI stay offline.
