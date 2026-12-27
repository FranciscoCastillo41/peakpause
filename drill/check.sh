#!/bin/bash
# Every check on the failure test itself. Needs cargo-deny and cargo-machete.
set -euo pipefail
cd "$(dirname "$0")"

cargo fmt --check
cargo clippy --locked --all-targets
cargo test --locked --quiet
cargo deny --locked check
cargo machete
