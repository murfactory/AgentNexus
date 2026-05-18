#!/usr/bin/env bash
# scripts/mcp/claude-stop-hook.sh
# Regenerate MCP docs if shared/lib/mcp/tools/ or handlers/ changed since last commit.
# Runs as a Claude Code Stop hook (async, after each session ends).

set -euo pipefail
cd "$(dirname "$0")/../.."

# Only trigger if tool source actually changed relative to HEAD
if git diff --quiet HEAD -- shared/lib/mcp/tools/ shared/lib/mcp/handlers/ ; then
  exit 0  # No tool changes — nothing to do
fi

echo "[mcp-stop-hook] Tool source changed — regenerating docs..." >&2
# npm script uses tsx --env-file=scripts/mcp/.env.generate-docs internally
npm run mcp:generate-docs >&2

# Auto-commit if any generated output is dirty
if ! git diff --quiet .claude/skills/mcp-nexus/ docs/mcp-tools.md app/api/public/v1/openapi.json/ ; then
  git add .claude/skills/mcp-nexus/ docs/mcp-tools.md app/api/public/v1/openapi.json/
  git commit -m "chore(mcp): regenerate tool docs [skip ci]"
  echo "[mcp-stop-hook] Auto-committed regenerated docs." >&2
else
  echo "[mcp-stop-hook] Generated docs already up to date." >&2
fi
