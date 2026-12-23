#!/usr/bin/env bash
# Recreate AI instruction symlinks pointing to AGENTS.md.
# Run this if the symlinks are ever lost:  npm run symlinks:fix

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ ! -f AGENTS.md ] || [ -L AGENTS.md ]; then
    echo "AGENTS.md must be a regular file before recreating symlinks."
    exit 1
fi

echo "Creating AI instruction symlinks → AGENTS.md"

rm -f CLAUDE.md
ln -s AGENTS.md CLAUDE.md
echo "  ✅ CLAUDE.md -> AGENTS.md"

rm -f .github/copilot-instructions.md
ln -s ../AGENTS.md .github/copilot-instructions.md
echo "  ✅ .github/copilot-instructions.md -> ../AGENTS.md"

rm -f .github/AGENTS.md
ln -s ../AGENTS.md .github/AGENTS.md
echo "  ✅ .github/AGENTS.md -> ../AGENTS.md"

echo ""
echo "Done. Run 'git add AGENTS.md CLAUDE.md .github/copilot-instructions.md .github/AGENTS.md' if needed."
