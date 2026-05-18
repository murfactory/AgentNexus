// scripts/mcp/install-hooks.js
// Idempotently installs the MCP pre-push hook into .git/hooks/pre-push.
// Run via: npm run mcp:install-hooks
// Also prints a note if the Claude Stop hook needs to be activated via .claude/settings.json.

const fs = require("node:fs");
const path = require("node:path");

// Support both: run from Nexus-App root (worktree) or from repo root (monorepo)
// Walk up until we find the .git directory.
function findGitRoot(start) {
  let dir = start;
  while (true) {
    if (fs.existsSync(path.join(dir, ".git"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("Could not find .git directory from " + start);
    dir = parent;
  }
}

const nexusRoot = path.resolve(__dirname, "..", "..");
const gitRoot = findGitRoot(nexusRoot);
const hooksDir = path.join(gitRoot, ".git", "hooks");
const hookFile = path.join(hooksDir, "pre-push");
const hookSrc = path.resolve(__dirname, "pre-push-hook.sh");

const marker = "# mcp-pre-push-hook";

// Ensure hooks dir exists (it always should in a valid git repo)
if (!fs.existsSync(hooksDir)) {
  fs.mkdirSync(hooksDir, { recursive: true });
}

let content = fs.existsSync(hookFile)
  ? fs.readFileSync(hookFile, "utf8")
  : "#!/usr/bin/env bash\nset -e\n";

if (!content.includes(marker)) {
  // Append the hook invocation
  content += `\n${marker}\nbash "${hookSrc}"\n`;
  fs.writeFileSync(hookFile, content, "utf8");
  fs.chmodSync(hookFile, 0o755);
  console.log(`[mcp:install-hooks] Installed pre-push hook -> ${hookFile}`);
} else {
  console.log("[mcp:install-hooks] pre-push hook already installed — skipped.");
}

console.log("");
console.log("[mcp:install-hooks] Stop hook is registered in .claude/settings.json.");
console.log("  It auto-regenerates docs when tool source changes at session end.");
console.log("");
console.log("[mcp:install-hooks] Done.");
