#!/usr/bin/env bash
# scripts/mcp/pre-push-hook.sh
# Block push if shared/lib/mcp/tools/ or handlers/ changed relative to HEAD
# but generated docs are still dirty / uncommitted.
# Installed into .git/hooks/pre-push by scripts/mcp/install-hooks.js.

set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

# Determine working dir — supports both monorepo (worktree) and standalone layouts
NEXUS_DIR="."
if [ -d "Nexus-App" ]; then
  NEXUS_DIR="Nexus-App"
fi

TOOLS_PATH="${NEXUS_DIR}/shared/lib/mcp/tools"
SKILL_PATH="${NEXUS_DIR}/.claude/skills/mcp-nexus"
DOCS_PATH="${NEXUS_DIR}/docs/mcp-tools.md"
OPENAPI_PATH="${NEXUS_DIR}/app/api/public/v1/openapi.json"

# If no tool source changed, nothing to check
if git diff --quiet HEAD -- "${TOOLS_PATH}/" 2>/dev/null; then
  exit 0
fi

# Check that all generated artifacts are committed
DIRTY=0
if ! git diff --quiet HEAD -- "${SKILL_PATH}/" 2>/dev/null; then DIRTY=1; fi
if ! git diff --quiet HEAD -- "${DOCS_PATH}" 2>/dev/null; then DIRTY=1; fi
if ! git diff --quiet HEAD -- "${OPENAPI_PATH}/" 2>/dev/null; then DIRTY=1; fi

if [ "$DIRTY" -eq 1 ]; then
  echo "ERROR [mcp-pre-push]: MCP tool source changed but generated docs are dirty." >&2
  echo "  Run 'npm run mcp:generate-docs' from ${NEXUS_DIR}/ and commit the output before pushing." >&2
  exit 1
fi

exit 0
