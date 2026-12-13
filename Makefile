UV_API := uv run --project api

.PHONY: test lint eval

test:
	cd api && uv run pytest
	$(UV_API) pytest evals

lint:
	cd api && uv run ruff check && uv run ruff format --check && uv run mypy
	$(UV_API) ruff check evals
	$(UV_API) ruff format --check evals
	$(UV_API) mypy --config-file evals/mypy.ini evals

eval:
	$(UV_API) python -m evals.run $(ARGS)
