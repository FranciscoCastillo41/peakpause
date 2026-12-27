#!/bin/bash
# The whole test: builds the agent of a commit, breaks 800 copies of it, and writes the score.
# Usage: bash drill/run.sh COMMIT SEED OUT.jsonl
# Needs Linux, Rust, curl, openssl and faketime. Takes about 90 minutes and 2 GB of memory.
set -euo pipefail
commit=$(git rev-parse "$1^{commit}")
seed=$2
out=$(realpath -m "$3")
cd "$(dirname "$0")"

work=$(mktemp -d)
trap 'git worktree remove --force "$work/source"' EXIT
git worktree add --detach "$work/source" "$commit"
cargo build --locked --release --manifest-path "$work/source/agent/Cargo.toml" --target-dir "$work/agent"
cargo build --locked --release --target-dir "$work/drill"

"$work/drill/release/peakpause-drill" run \
  --agent "$work/agent/release/peakpause-agent" --commit "$commit" --seed "$seed" \
  --work "$work/run" --out "$out"
