#!/usr/bin/env bash
# Verify AGENTS.md is the canonical AI instructions file and the related
# paths are valid symlinks that resolve to it.

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

FAIL=0

if [ ! -f AGENTS.md ] || [ -L AGENTS.md ]; then
    echo "❌ AGENTS.md must be a regular file"
    FAIL=1
else
    echo "✅ AGENTS.md is a regular file"
fi

canonical=$(realpath AGENTS.md 2>/dev/null || true)

check_link() {
    local link="$1"
    if [ ! -L "$link" ]; then
        echo "❌ $link is missing or not a symlink"
        FAIL=1
        return
    fi

    local target resolved
    target=$(readlink "$link")
    resolved=$(realpath "$link" 2>/dev/null || true)
    if [ -z "$resolved" ] || [ ! -f "$resolved" ]; then
        echo "❌ $link -> $target (broken — target does not exist)"
        FAIL=1
        return
    fi
    if [ "$resolved" != "$canonical" ]; then
        echo "❌ $link -> $target (resolves to $resolved, expected AGENTS.md)"
        FAIL=1
        return
    fi
    echo "✅ $link -> $target"
}

check_link "CLAUDE.md"
check_link ".github/copilot-instructions.md"
check_link ".github/AGENTS.md"

if [ "$FAIL" -ne 0 ]; then
    echo ""
    echo "Fix: run 'npm run symlinks:fix' locally and commit the result."
    exit 1
fi

echo "✅ symlinks OK"
