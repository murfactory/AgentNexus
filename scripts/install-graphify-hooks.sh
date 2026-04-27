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
# graphify pre-push: catch "forgot to commit graph updates" before they leave the laptop.
#
# Why this isn't `graphify update .`: community detection is not strictly idempotent,
# so re-running update on unchanged code can produce a tiny diff and would block every
# push. Instead, this hook verifies graphify-out/ matches HEAD — if you ran graphify
# update (or npm run pr / graphify hook post-commit) and forgot to commit the result,
# the hook stops you. If everything is committed, it gets out of the way.

REPO_ROOT="$(git rev-parse --show-toplevel)"
[ -d "$REPO_ROOT/graphify-out" ] || exit 0

cd "$REPO_ROOT"

if ! git diff --quiet HEAD -- graphify-out/ 2>/dev/null; then
  echo "" >&2
  echo "✗ graphify pre-push: uncommitted changes in graphify-out/" >&2
  echo "" >&2
  git status --short -- graphify-out/ >&2
  echo "" >&2
  echo "  These look like graph updates that were never committed. Either:" >&2
  echo "    • git add graphify-out/ && git commit --amend --no-edit   (fold into last commit)" >&2
  echo "    • git checkout HEAD -- graphify-out/                     (discard them)" >&2
  echo "" >&2
  exit 1
fi

if git diff --name-only HEAD~1 HEAD 2>/dev/null | grep -qE '\.md$'; then
  echo "⚠ *.md files changed in this branch. If they were spec/plan updates, consider" >&2
  echo "  /graphify --update . in Claude Code to refresh doc-side edges before merging." >&2
fi

exit 0
HOOK

chmod +x "$PRE_PUSH"
echo "✔ pre-push hook installed at $PRE_PUSH"
echo "  Blocks pushes when graphify-out/ has uncommitted changes."
