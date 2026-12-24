#!/bin/bash
# Every check on the agent. Needs cargo-deny and cargo-machete.
set -euo pipefail
cd "$(dirname "$0")"

cargo fmt --check
cargo clippy --locked --all-targets
cargo test --locked --quiet
cargo test --locked --quiet --release budgets
cargo deny --locked check
cargo machete

# The forecast writes the log and the agent checks it, so both must still agree on every byte.
written=$(mktemp)
trap 'rm -f "$written"' EXIT
(cd ../forecast && uv run --locked --quiet python ../agent/tests/write_calls.py "$written")
cmp "$written" tests/data/calls.jsonl
