#!/bin/bash
# Every check a pull request must pass. Works from a fresh clone.
set -euo pipefail
cd "$(dirname "$0")/.."

LOG=ledger/calls.jsonl
# CI sets this to the commit before a push to main, where origin/main already is the new commit.
BASE=${BASE:-origin/main}

(
  cd forecast
  uv sync --locked --quiet
  uv run ruff format --check
  uv run ruff check
  uv run pyright
  uv run pytest --quiet
  uv run peakcall verify
)

# The hash chain can't show that entries were cut off the end, so the old log must be the start of this one.
if ! git cat-file -e "$BASE^{commit}"; then
  echo "can't compare the call log: fetch $BASE first" >&2
  exit 1
fi
if git cat-file -e "$BASE:$LOG" 2>/dev/null; then
  git show "$BASE:$LOG" | cmp -n "$(git cat-file -s "$BASE:$LOG")" - "$LOG"
fi
