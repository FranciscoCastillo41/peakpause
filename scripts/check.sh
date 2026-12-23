#!/bin/bash
# Every check a pull request must pass. Works from a fresh clone.
set -euo pipefail
cd "$(dirname "$0")/.."

(
  cd forecast
  uv sync --locked --quiet
  uv run ruff format --check
  uv run ruff check
  uv run pyright
  uv run pytest --quiet
  # The public log must be intact at every commit.
  uv run peakcall verify
)
