#!/bin/bash
# Every check on the training job.
set -euo pipefail
cd "$(dirname "$0")"

uv sync --locked --quiet
uv run ruff format --check
uv run ruff check
uv run pyright
uv run pytest --quiet
