#!/usr/bin/env node
// scripts/feedback-worker/worker.mjs
/**
 * Feedback Auto-Fix Runner — Phase 2 M1.
 *
 * Pollt GHE-Issues in RSM-Digital-Solutions/RSM-Solution-Nexus mit Label
 * user-feedback (ohne auto-fix-* / needs-human Labels), ruft Claude Code CLI
 * autonom auf, committet / pusht / mergt / deployt oder eskaliert via Kommentar.
 *
 * Required env:
 *   FEEDBACK_WORKER_API_URL       e.g. https://rsm-nxs-prd-8r2.azurewebsites.net
 *   FEEDBACK_WORKER_API_KEY       shared secret
 *   FEEDBACK_GITHUB_REPO          owner/repo (default RSM-Digital-Solutions/RSM-Solution-Nexus)
 *   GH_TOKEN                      PAT with repo scope
 *   ANTHROPIC_AUTH_TOKEN          Claude Code auth
 *   LOCAL_REPO_PATH               path to local clone that the worker operates on
 *
 * Optional:
 *   FEEDBACK_WORKER_ENABLED       default true (false = kill-switch, keeps polling)
 *   FEEDBACK_WORKER_POLL_INTERVAL_MS  default 60000
 *   FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS  default 1800000
 *   FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS  default 3600000
 *   FEEDBACK_WORKER_CLAUDE_STALL_MS         default 300000
 *   FEEDBACK_WORKER_MAX_TURNS               default 50
 *   WORKER_ID                               default hostname-feedback
 */

import { hostname } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { createEmitter, createHeartbeat } from './lib/event-emitter.mjs';
import {
  listEligibleIssues,
  addLabels,
  removeLabels,
  commentOnIssue,
  createPullRequest,
  waitForPrChecks,
  mergePr,
  triggerProdDeploy,
} from './lib/github-issues.mjs';
import {
  fetchOrigin,
  checkoutMainFresh,
  createBranchFromMain,
  configureIdentity,
  gitStatusPorcelain,
  headSha,
  filesChangedSince,
  diffStatSummary,
  pushBranch,
  resetHard,
} from './lib/git-ops.mjs';
import { runClaude, extractDecision, extractPlan } from './lib/claude-runner.mjs';
import { checkSelfLoop } from './lib/self-loop-guard.mjs';
import { buildPrompt, buildPrBody, buildEscalationComment } from './lib/prompt-builder.mjs';
import { branchName, formatPrTitle } from './lib/slugify.mjs';

const REPO = process.env.FEEDBACK_GITHUB_REPO || 'RSM-Digital-Solutions/RSM-Solution-Nexus';
const API_URL = process.env.FEEDBACK_WORKER_API_URL;
const API_KEY = process.env.FEEDBACK_WORKER_API_KEY;
const GH_TOKEN = process.env.GH_TOKEN;
const ANTHROPIC_AUTH_TOKEN = process.env.ANTHROPIC_AUTH_TOKEN;
const LOCAL_REPO_PATH = process.env.LOCAL_REPO_PATH;
const POLL_MS = Number(process.env.FEEDBACK_WORKER_POLL_INTERVAL_MS) || 60_000;
const SOFT_TIMEOUT = Number(process.env.FEEDBACK_WORKER_CLAUDE_SOFT_TIMEOUT_MS) || 30 * 60_000;
const HARD_TIMEOUT = Number(process.env.FEEDBACK_WORKER_CLAUDE_HARD_TIMEOUT_MS) || 60 * 60_000;
const STALL_MS = Number(process.env.FEEDBACK_WORKER_CLAUDE_STALL_MS) || 5 * 60_000;
const MAX_TURNS = Number(process.env.FEEDBACK_WORKER_MAX_TURNS) || 50;
const WORKER_ID = process.env.WORKER_ID || `${hostname()}-feedback`;

function isEnabled() {
  return (process.env.FEEDBACK_WORKER_ENABLED ?? 'true').toLowerCase() !== 'false';
}

if (!API_URL || !API_KEY || !GH_TOKEN || !ANTHROPIC_AUTH_TOKEN || !LOCAL_REPO_PATH) {
  console.error('ERROR: FEEDBACK_WORKER_API_URL, FEEDBACK_WORKER_API_KEY, GH_TOKEN, ANTHROPIC_AUTH_TOKEN, LOCAL_REPO_PATH must be set.');
  process.exit(1);
}

const emitter = createEmitter({ apiUrl: API_URL, apiKey: API_KEY, workerId: WORKER_ID });
const heartbeat = createHeartbeat({ apiUrl: API_URL, apiKey: API_KEY, workerId: WORKER_ID, hostname: hostname() });

// Circuit breaker state
const failureWindow = [];
let pausedUntil = 0;
function recordOutcome(ok) {
  failureWindow.push({ ts: Date.now(), ok });
  while (failureWindow.length > 3) failureWindow.shift();
  const last3 = failureWindow.slice(-3);
  if (last3.length === 3 && last3.every((e) => !e.ok)) {
    pausedUntil = Date.now() + 60 * 60_000; // pause 1h
    console.warn(`[worker] Circuit breaker open until ${new Date(pausedUntil).toISOString()}`);
  }
}

function getFeatureType(issue) {
  const labels = new Set(issue.labels || []);
  if (labels.has('feature-request')) return 'feature';
  return 'bug';
}

async function processIssue(issue) {
  const log = (level, msg) => console.log(`[${new Date().toISOString()}] [#${issue.number}] ${level}: ${msg}`);

  emitter.emit('job-claimed', issue, `Worker ${WORKER_ID} claimed #${issue.number}`);

  // Self-loop guard (also applies when approved-by-admin is set — defensive)
  const loopCheck = await checkSelfLoop({ issue, repo: REPO, token: GH_TOKEN }).catch(() => ({ isLoop: false }));
  if (loopCheck.isLoop) {
    await commentOnIssue(REPO, issue.number, `🤖 **Möglicher Self-Loop.**\n\n${loopCheck.reason}\n\nBitte manuell prüfen — Worker überspringt.`, GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    emitter.emit('escalated', issue, 'Self-loop guard', { reason: loopCheck.reason, matchedFiles: loopCheck.matchedFiles });
    recordOutcome(true); // loop-escalation isn't a failure
    return;
  }

  // Claim: add auto-fix-running label; remove needs-human if approved-by-admin was set
  await addLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN);
  await removeLabels(REPO, issue.number, ['approved-by-admin', 'needs-human'], GH_TOKEN).catch(() => {});

  // Git-Reset: fresh main checkout, fetch, branch
  await resetHard(LOCAL_REPO_PATH).catch(() => {});
  await fetchOrigin(LOCAL_REPO_PATH);
  await checkoutMainFresh(LOCAL_REPO_PATH, 'main');
  const branch = branchName(issue.number, issue.title);
  await createBranchFromMain(LOCAL_REPO_PATH, branch, 'main');
  await configureIdentity(LOCAL_REPO_PATH, 'Feedback Worker', 'feedback-worker@rsm');

  const featureType = getFeatureType(issue);
  const prompt = buildPrompt({ issue, repoPath: LOCAL_REPO_PATH, featureType });

  emitter.emit('analysis-started', issue, 'Running claude CLI');

  // Buffered last-20-lines of claude output for event visibility
  const recentLines = [];
  function flushRecent(force = false) {
    if (!recentLines.length) return;
    if (!force && recentLines.length < 10) return;
    const chunk = recentLines.splice(0, recentLines.length).join('\n');
    emitter.emit('claude-output', issue, null, { lines: chunk.split('\n').slice(-20) });
  }

  let chunkFlushTimer = setInterval(() => flushRecent(true), 20_000);

  const result = await runClaude({
    promptText: prompt,
    cwd: LOCAL_REPO_PATH,
    anthropicAuthToken: ANTHROPIC_AUTH_TOKEN,
    maxTurns: MAX_TURNS,
    softTimeoutMs: SOFT_TIMEOUT,
    hardTimeoutMs: HARD_TIMEOUT,
    stallTimeoutMs: STALL_MS,
    onChunk: (line) => { recentLines.push(line); if (recentLines.length > 40) recentLines.splice(0, recentLines.length - 40); },
  });
  clearInterval(chunkFlushTimer);
  flushRecent(true);

  if (result.killedReason) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Timeout** (${result.killedReason}) — Claude wurde abgebrochen. Bitte Scope prüfen oder manuell fixen.`, GH_TOKEN).catch(() => {});
    emitter.emit('escalated', issue, `Timeout: ${result.killedReason}`, { stderr: result.stderr.slice(-1000) });
    recordOutcome(false);
    return;
  }

  const decision = extractDecision(result.stdout);
  if (!decision || !decision.decision) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Parsing-Fehler**: Claude hat keinen DECISION-Block geliefert. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'No DECISION block', { stdoutTail: result.stdout.slice(-1000) });
    recordOutcome(false);
    return;
  }

  emitter.emit('decision', issue, `decision=${decision.decision}`, { decision: decision.decision, reason: decision.reason, plan: decision.plan });

  if (decision.decision === 'escalate') {
    const plan = extractPlan(result.stdout) || { plan: decision.plan, risk: decision.reason };
    await resetHard(LOCAL_REPO_PATH).catch(() => {});
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['needs-human'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, buildEscalationComment({ plan, issueNumber: issue.number }), GH_TOKEN);
    emitter.emit('escalated', issue, decision.reason, { decision, plan });
    recordOutcome(true);
    return;
  }

  // proceed path: verify commit exists on branch
  const dirty = await gitStatusPorcelain(LOCAL_REPO_PATH);
  if (dirty) {
    // Claude left uncommitted changes — treat as failed
    await resetHard(LOCAL_REPO_PATH).catch(() => {});
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Kein Commit erstellt** — Claude ließ uncommittete Änderungen zurück. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'Claude produced no commit (dirty tree)', {});
    recordOutcome(false);
    return;
  }

  const changedFiles = await filesChangedSince(LOCAL_REPO_PATH, `origin/main`).catch(() => []);
  if (changedFiles.length === 0) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **Kein Diff** — Claude hat nichts geändert. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, 'No changes on branch', {});
    recordOutcome(false);
    return;
  }

  const commitSha = await headSha(LOCAL_REPO_PATH).catch(() => null);
  const diffStat = await diffStatSummary(LOCAL_REPO_PATH, 'origin/main').catch(() => '');
  emitter.emit('commit', issue, `commit ${commitSha}`, { commit: commitSha, files: changedFiles.slice(0, 30), diffStat });

  await pushBranch(LOCAL_REPO_PATH, branch, GH_TOKEN);
  emitter.emit('pushed', issue, `pushed ${branch}`);

  const prTitle = formatPrTitle(issue.title, issue.number);
  const prBody = buildPrBody({
    issueNumber: issue.number,
    plan: decision.plan,
    changedFiles,
    diffStat,
    commitSha: commitSha || '(unknown)',
    adminUrl: `${API_URL}/de/admin/feedback-worker`,
  });
  const prLabels = ['auto-fix', 'user-feedback', featureType === 'feature' ? 'feature-request' : 'bug'];
  const prUrl = await createPullRequest({
    repo: REPO,
    branch,
    title: prTitle,
    body: prBody,
    labels: prLabels,
    token: GH_TOKEN,
    cwd: LOCAL_REPO_PATH,
  });
  emitter.emit('pr-created', issue, prUrl, { prUrl });

  const checks = await waitForPrChecks({ repo: REPO, prUrl, token: GH_TOKEN, timeoutMs: 15 * 60_000 });
  if (!checks.ok) {
    await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
    await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
    await commentOnIssue(REPO, issue.number, `🤖 **CI-Fehler**: ${checks.reason}. PR: ${prUrl}. Bitte manuell prüfen.`, GH_TOKEN).catch(() => {});
    emitter.emit('failed', issue, `CI failed: ${checks.reason}`, { prUrl });
    recordOutcome(false);
    return;
  }
  emitter.emit('ci-passed', issue, 'CI green');

  const mergeCommit = await mergePr({ repo: REPO, prUrl, token: GH_TOKEN });
  emitter.emit('merged', issue, `merged ${mergeCommit}`, { prUrl, mergeCommit });

  const deployUrl = await triggerProdDeploy({ repo: REPO, token: GH_TOKEN }).catch(() => null);
  emitter.emit('deploy-triggered', issue, deployUrl || 'run url unknown', { runUrl: deployUrl });

  await commentOnIssue(
    REPO,
    issue.number,
    `🤖 **Auto-Fix done** — gemergt in ${mergeCommit || prUrl}. Deploy: ${deployUrl || '(triggered)'}`,
    GH_TOKEN
  ).catch(() => {});
  await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
  await addLabels(REPO, issue.number, ['auto-fix-done'], GH_TOKEN).catch(() => {});

  emitter.emit('done', issue, 'complete');
  recordOutcome(true);
}

async function mainLoop() {
  console.log(`[worker] Feedback auto-fix runner ${WORKER_ID} starting — repo ${REPO}`);
  while (true) {
    try {
      await heartbeat(isEnabled() ? 'idle' : 'paused');

      if (!isEnabled()) {
        await sleep(POLL_MS);
        continue;
      }

      if (Date.now() < pausedUntil) {
        await heartbeat('paused', { reason: 'circuit-breaker', until: new Date(pausedUntil).toISOString() });
        await sleep(POLL_MS);
        continue;
      }

      const issues = await listEligibleIssues({ repo: REPO, token: GH_TOKEN }).catch((err) => {
        console.warn(`[worker] listEligibleIssues failed: ${err.message}`);
        return [];
      });

      if (issues.length === 0) {
        await sleep(POLL_MS);
        continue;
      }

      const issue = issues[0];
      await heartbeat('running', { issueNumber: issue.number });

      try {
        await processIssue(issue);
      } catch (err) {
        console.error(`[worker] processIssue ${issue.number} threw:`, err);
        await removeLabels(REPO, issue.number, ['auto-fix-running'], GH_TOKEN).catch(() => {});
        await addLabels(REPO, issue.number, ['auto-fix-failed'], GH_TOKEN).catch(() => {});
        await commentOnIssue(REPO, issue.number, `🤖 **Worker-Fehler**: ${err.message.slice(0, 500)}`, GH_TOKEN).catch(() => {});
        emitter.emit('failed', issue, `Worker exception: ${err.message.slice(0, 300)}`);
        recordOutcome(false);
      }
      await emitter.flushNow().catch(() => {});
    } catch (outer) {
      console.error(`[worker] loop error:`, outer);
    }
    await sleep(POLL_MS);
  }
}

mainLoop().catch((err) => {
  console.error('fatal:', err);
  process.exit(1);
});
