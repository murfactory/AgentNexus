#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync("graphify-out")) {
  console.error("graphify-out/ not found. Run /graphify . in Claude Code first to bootstrap the graph.");
  process.exit(1);
}

try {
  execSync("graphify --help", { stdio: "ignore" });
} catch {
  console.error("graphify CLI not found in PATH. Install with: pip install graphifyy");
  process.exit(1);
}

console.log("→ graphify update . (AST refresh, no LLM cost)");
execSync("graphify update .", { stdio: "inherit" });

console.log("→ git add graphify-out/graph.json graphify-out/graph.html graphify-out/manifest.json graphify-out/GRAPH_REPORT.md");
execSync("git add graphify-out/graph.json graphify-out/graph.html graphify-out/manifest.json graphify-out/GRAPH_REPORT.md", { stdio: "inherit" });

const docDiff = execSync("git diff --name-only --cached HEAD -- '*.md'", { encoding: "utf8" }).trim();
const docCommitted = execSync("git diff --name-only HEAD~1 HEAD -- '*.md' 2>/dev/null || true", { encoding: "utf8" }).trim();

if (docDiff || docCommitted) {
  console.log("");
  console.log("⚠ *.md files changed in this branch.");
  console.log("  AST update covers code edges only. To refresh doc-side edges (Cross-Doc-Surprise),");
  console.log("  run /graphify --update . in Claude Code (LLM, ~10× cheaper than full rebuild),");
  console.log("  then git add the refreshed graphify-out/ files before pushing.");
}

console.log("✔ Graph synced.");
