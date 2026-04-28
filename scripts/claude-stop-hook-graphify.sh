#!/usr/bin/env bash
# Claude Code Stop hook — graphify auto-refresh.
#
# Wired in .claude/settings.json. Runs after every Claude Code session that
# happens in this repo. Belt-and-braces complement to `npm run pr` and the
# pre-push hook: if the session forgot to refresh the graph, we do it for them.
#
# Behavior:
#   1. Resolve a working graphify (PATH, then python -m graphify, then common
#      Windows Python install paths).
#   2. Run `graphify update .` — incremental, AST-only for code, very fast
#      when the manifest already matches the working tree.
#   3. If graphify-out/ changed, git-add the four output files and create a
#      single `chore(graphify): auto-refresh after Claude session` commit
#      with --no-verify (so the pre-commit hook chain doesn't snowball).
#   4. Doc-side edges (.md changes) still need a manual `/graphify --update .`
#      via the Claude Code skill — we can't dispatch LLM subagents from a
#      shell hook. The script prints a hint when *.md files were touched.
#
# Silent on success. Never exits non-zero — broken graphify must not break
# the user's session loop.

set +e

# ---- Resolve repo root --------------------------------------------------
REPO=$(git rev-parse --show-toplevel 2>/dev/null)
[ -n "$REPO" ] || exit 0
cd "$REPO" || exit 0

# Skip if graphify isn't bootstrapped here yet.
[ -d graphify-out ] || exit 0

# ---- Find a graphify invocation ----------------------------------------
GRAPHIFY=""
CANDIDATES=(
  "graphify"
  "python -m graphify"
  "python3 -m graphify"
  "py -m graphify"
)
# Windows: pip-installs often don't put Scripts/ on the bash PATH.
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    for v in 314 313 312 311 310; do
      CANDIDATES+=("/c/Python${v}/python.exe -m graphify")
    done
    ;;
esac
for cand in "${CANDIDATES[@]}"; do
  if eval "$cand --help" >/dev/null 2>&1; then
    GRAPHIFY="$cand"
    break
  fi
done
[ -n "$GRAPHIFY" ] || exit 0

# ---- Run incremental update --------------------------------------------
# Output suppressed — log noise during a Claude session is annoying. If you
# need to debug, run `graphify update .` manually.
eval "$GRAPHIFY update ." >/dev/null 2>&1

# ---- Stage + commit if anything changed --------------------------------
if ! git diff --quiet -- graphify-out/ 2>/dev/null; then
  git add \
    graphify-out/graph.json \
    graphify-out/graph.html \
    graphify-out/manifest.json \
    graphify-out/GRAPH_REPORT.md 2>/dev/null

  # --no-verify so a slow pre-commit hook doesn't double-fire on top of an
  # already-running session-stop hook. The graphify diff is mechanical, not
  # something a linter cares about.
  git commit \
    -m "chore(graphify): auto-refresh after Claude session" \
    --no-verify >/dev/null 2>&1
fi

# ---- Hint on doc-side edges --------------------------------------------
# AST-only update covers code edges. Doc/spec changes need an LLM pass.
DOC_DIRTY=$(git diff --name-only HEAD -- '*.md' 2>/dev/null | head -n1)
if [ -n "$DOC_DIRTY" ]; then
  # Single line on stderr — most Stop-hook UIs surface it lightly without
  # nagging the user. No echo when nothing changed.
  echo "graphify: *.md files dirty — run /graphify --update . in a Claude session for doc edges" >&2
fi

exit 0
