#!/bin/bash
# Runs the checks when Claude tries to finish, and sends it back if they fail.
cd "$CLAUDE_PROJECT_DIR" || exit 2

# Nothing changed since the last commit, so there is nothing new to check.
[ -z "$(git status --porcelain)" ] && exit 0

bash scripts/check.sh >&2 && exit 0
echo "Checks failed"
exit 2
