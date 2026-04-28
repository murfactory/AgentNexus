#!/usr/bin/env node
import { execSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync("graphify-out")) {
  console.error("graphify-out/ not found. Run /graphify . in Claude Code first to bootstrap the graph.");
  process.exit(1);
}

// Resolve a working `graphify` invocation. Falls back through:
//   1. `graphify` on PATH (when `pip install --user graphifyy` put scripts on PATH)
//   2. `python -m graphify` / `python3 -m graphify` / `py -m graphify`
//   3. Common Windows Python install paths (covers Windows Bash sessions
//      that don't auto-load the Python install on PATH)
function resolveGraphify() {
  const candidates = [
    ["graphify"],
    ["python", "-m", "graphify"],
    ["python3", "-m", "graphify"],
    ["py", "-m", "graphify"],
  ];
  if (process.platform === "win32") {
    const versions = ["314", "313", "312", "311", "310"];
    for (const v of versions) {
      candidates.push([`C:\\Python${v}\\python.exe`, "-m", "graphify"]);
    }
  }
  for (const cand of candidates) {
    const [cmd, ...args] = cand;
    const probe = spawnSync(cmd, [...args, "--help"], { stdio: "ignore" });
    if (probe.status === 0) return cand;
  }
  return null;
}

const cmd = resolveGraphify();
if (!cmd) {
  console.error("graphify CLI not found. Install with: pip install graphifyy");
  console.error("(Tried: `graphify`, `python -m graphify`, `py -m graphify`, common Windows Python paths.)");
  process.exit(1);
}

const [bin, ...prefix] = cmd;
// Wrap binaries containing spaces (Windows paths) in double-quotes for shell.
const binShell = bin.includes(" ") ? `"${bin}"` : bin;
const updateCmd = [binShell, ...prefix, "update", "."].join(" ");

// Snapshot report + html before the AST update. If graphify refuses to overwrite
// graph.json (because it contains LLM-extracted doc nodes from a prior
// `/graphify --update`), the CLI still regenerates report and html from the
// smaller AST-only graph — which would silently drop those doc nodes from the
// human-readable outputs. We restore them in that case.
const reportPath = "graphify-out/GRAPH_REPORT.md";
const htmlPath = "graphify-out/graph.html";
const reportBefore = existsSync(reportPath) ? readFileSync(reportPath) : null;
const htmlBefore = existsSync(htmlPath) ? readFileSync(htmlPath) : null;

console.log(`→ ${[bin, ...prefix].join(" ")} update . (AST refresh, no LLM cost)`);
let updateOut = "";
try {
  updateOut = execSync(`${updateCmd} 2>&1`, { encoding: "utf8" });
} catch (e) {
  updateOut = (e.stdout || "") + (e.stderr || "");
  process.stdout.write(updateOut);
  process.exit(e.status ?? 1);
}
process.stdout.write(updateOut);

if (/Refusing to overwrite/i.test(updateOut)) {
  if (reportBefore) writeFileSync(reportPath, reportBefore);
  if (htmlBefore) writeFileSync(htmlPath, htmlBefore);
  console.log("");
  console.log("ℹ AST update would have shrunk the graph (LLM-extracted doc nodes preserved in graph.json).");
  console.log("  Restored GRAPH_REPORT.md and graph.html from pre-update snapshot to keep them consistent.");
}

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
