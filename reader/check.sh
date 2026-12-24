#!/bin/bash
# Every check on the rate reader. Needs no model and no download.
set -euo pipefail
cd "$(dirname "$0")"

uv sync --locked --quiet
uv run ruff format --check
uv run ruff check
uv run pyright
uv run pytest --quiet
