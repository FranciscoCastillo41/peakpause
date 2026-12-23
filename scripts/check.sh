#!/bin/bash
# Every check a pull request must pass. Works from a fresh clone.
set -euo pipefail
cd "$(dirname "$0")/.."

LOG=ledger/calls.jsonl

(
  cd forecast
  uv sync --locked --quiet
  uv run ruff format --check
  uv run ruff check
  uv run pyright
  uv run pytest --quiet
  uv run peakcall verify
)

# The hash chain can't show that entries were cut off the end, so main's log must be the start of this one.
if git cat-file -e "origin/main:$LOG" 2>/dev/null; then
  git show "origin/main:$LOG" | cmp -n "$(git cat-file -s "origin/main:$LOG")" - "$LOG"
fi
