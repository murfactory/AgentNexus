#!/usr/bin/env bash
# One-shot installer that wires graphify into the local git workflow.
# Run once per machine after cloning: `npm run graph:hooks`
set -euo pipefail

HOOK_DIR="$(git rev-parse --git-path hooks 2>/dev/null)"
if [ -z "$HOOK_DIR" ]; then
  echo "Not in a git repo. Aborting."
  exit 1
fi
mkdir -p "$HOOK_DIR"
PRE_PUSH="$HOOK_DIR/pre-push"

cat > "$PRE_PUSH" <<'HOOK'
#!/usr/bin/env bash
# graphify pre-push: ensure graphify-out/ matches actual code before push.
# AST is free and fast; this catches "forgot to commit graph" cases.
# Doc-side updates need /graphify --update . in Claude Code (LLM) — this hook only warns.

REPO_ROOT="$(git rev-parse --show-toplevel)"
[ -d "$REPO_ROOT/graphify-out" ] || exit 0

cd "$REPO_ROOT"

# git on Windows runs hooks in a stripped-down PATH. Try common Python install locations
# so the hook works for users who installed graphify via `pip install graphifyy`.
if ! command -v graphify >/dev/null 2>&1; then
  for p in /c/Python3*/Scripts \
           "$HOME/AppData/Local/Programs/Python/Python3"*/Scripts \
           "$HOME/scoop/apps/python/current/Scripts" \
           "$HOME/.local/bin" \
           /usr/local/bin; do
    [ -d "$p" ] && [ -x "$p/graphify" ] || [ -f "$p/graphify.exe" ] && PATH="$p:$PATH"
  done
fi

if ! command -v graphify >/dev/null 2>&1; then
  echo "⚠ graphify CLI not found — skipping pre-push graph check." >&2
  echo "  Install with: pip install graphifyy   (then \`npm run graph:hooks\` again)" >&2
  exit 0
fi

BEFORE=$(sha256sum graphify-out/graph.json 2>/dev/null | cut -d' ' -f1 || echo "")
graphify update . >/dev/null 2>&1 || true
AFTER=$(sha256sum graphify-out/graph.json 2>/dev/null | cut -d' ' -f1 || echo "")

if [ "$BEFORE" != "$AFTER" ]; then
  echo "" >&2
  echo "✗ graphify pre-push: graph.json was out of sync with code." >&2
  echo "  graphify update . has refreshed graphify-out/." >&2
  echo "  Stage the refreshed files (git add graphify-out/), commit, then push again." >&2
  echo "" >&2
  echo "  Bypass (not recommended): git push --no-verify" >&2
  echo "" >&2
  exit 1
fi

if git diff --name-only HEAD~1 HEAD 2>/dev/null | grep -qE '\.md$'; then
  echo "" >&2
  echo "⚠ Doc/spec files changed in this branch. The AST hook only refreshes code edges." >&2
  echo "  Consider running /graphify --update . in Claude Code before merging" >&2
  echo "  to refresh doc-side edges." >&2
  echo "" >&2
fi

exit 0
HOOK

chmod +x "$PRE_PUSH"
echo "✔ pre-push hook installed at $PRE_PUSH"
echo "  It will run \`graphify update .\` before every push and block if graph.json drifts."
echo ""
echo "Next: ensure graphify itself is installed: pip install graphifyy"
