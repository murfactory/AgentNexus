// scripts/feedback-worker/lib/github-issues.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, unlink, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

function ghEnv(token) {
  const env = { ...process.env };
  if (token) env.GH_TOKEN = token;
  return env;
}

/**
 * Runs `gh <args...>` with argv semantics (no shell) so bodies with backticks,
 * quotes, newlines etc. don't break command parsing.
 */
async function gh(args, { token, cwd, timeout = 60000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('gh', args, {
      env: ghEnv(token),
      cwd,
      timeout,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), stderr: stderr?.trim() || '' };
  } catch (err) {
    const msg = err.stderr?.trim() || err.message;
    throw new Error(`gh ${args.join(' ')}: ${msg}`);
  }
}

async function withBodyFile(body, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'fb-gh-body-'));
  const file = path.join(dir, 'body.md');
  await writeFile(file, body, 'utf-8');
  try {
    return await fn(file);
  } finally {
    await unlink(file).catch(() => {});
  }
}

/**
 * Returns issues with label user-feedback, minus those with any terminal/running label.
 * Includes open issues only. Grace-Period of 30s (skip issues created <30s ago) to avoid
 * label-race where Phase-1 widget is still applying its labels.
 */
export async function listEligibleIssues({ repo, token }) {
  const { stdout } = await gh(
    ['issue', 'list', '--repo', repo, '--state', 'open', '--label', 'user-feedback', '--json', 'number,title,body,labels,url,createdAt', '--limit', '100'],
    { token }
  );
  const items = JSON.parse(stdout || '[]');
  const now = Date.now();
  const blocking = new Set(['auto-fix-running', 'auto-fix-done', 'auto-fix-failed']);

  return items.filter((i) => {
    const labels = new Set((i.labels || []).map((l) => l.name));
    if ([...labels].some((l) => blocking.has(l))) return false;
    if (labels.has('needs-human') && !labels.has('approved-by-admin')) return false;
    const created = Date.parse(i.createdAt);
    if (!Number.isFinite(created) || now - created < 30_000) return false;
    return true;
  }).map((i) => ({
    number: i.number,
    title: i.title,
    body: i.body || '',
    html_url: i.url,
    labels: (i.labels || []).map((l) => l.name),
  }));
}

export async function addLabels(repo, number, labels, token) {
  await gh(['issue', 'edit', String(number), '--repo', repo, '--add-label', labels.join(',')], { token });
}

export async function removeLabels(repo, number, labels, token) {
  await gh(['issue', 'edit', String(number), '--repo', repo, '--remove-label', labels.join(',')], { token });
}

export async function commentOnIssue(repo, number, body, token) {
  return withBodyFile(body, (file) =>
    gh(['issue', 'comment', String(number), '--repo', repo, '--body-file', file], { token })
  );
}

export async function createPullRequest({ repo, branch, title, body, labels, token, cwd }) {
  return withBodyFile(body, async (file) => {
    const args = ['pr', 'create', '--repo', repo, '--base', 'main', '--head', branch,
      '--title', title, '--body-file', file];
    if (labels.length) {
      args.push('--label', labels.join(','));
    }
    const { stdout } = await gh(args, { token, cwd, timeout: 120_000 });
    const match = stdout.match(/https?:\/\/[^\s]+\/pull\/\d+/);
    return match ? match[0] : stdout;
  });
}

export async function waitForPrChecks({ repo, prUrl, token, timeoutMs = 15 * 60 * 1000, pollMs = 20_000 }) {
  const started = Date.now();
  const prNum = (prUrl.match(/\/pull\/(\d+)/) || [])[1];
  if (!prNum) throw new Error(`cannot extract PR number from ${prUrl}`);

  while (Date.now() - started < timeoutMs) {
    const { stdout } = await gh(
      ['pr', 'view', prNum, '--repo', repo, '--json', 'statusCheckRollup,mergeStateStatus,state'],
      { token }
    );
    const info = JSON.parse(stdout || '{}');
    const rollup = info.statusCheckRollup || [];
    const hasFail = rollup.some((c) => (c.conclusion && ['failure', 'timed_out', 'cancelled', 'action_required'].includes(c.conclusion)));
    const allDone = rollup.length > 0 && rollup.every((c) => !!c.conclusion);
    if (hasFail) return { ok: false, reason: 'CI check failed' };
    if (allDone && info.mergeStateStatus && info.mergeStateStatus !== 'BLOCKED') return { ok: true };
    if (rollup.length === 0 && info.mergeStateStatus === 'CLEAN') return { ok: true };
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return { ok: false, reason: 'CI timed out' };
}

export async function mergePr({ repo, prUrl, token }) {
  const prNum = (prUrl.match(/\/pull\/(\d+)/) || [])[1];
  if (!prNum) throw new Error(`cannot extract PR number from ${prUrl}`);
  await gh(['pr', 'merge', prNum, '--repo', repo, '--squash', '--delete-branch', '--admin'], { token, timeout: 120_000 }).catch(() => {});
  const { stdout } = await gh(['pr', 'view', prNum, '--repo', repo, '--json', 'mergeCommit,state'], { token });
  const info = JSON.parse(stdout || '{}');
  return info.mergeCommit?.oid || null;
}

export async function triggerProdDeploy({ repo, token }) {
  const { stdout } = await gh(
    ['workflow', 'run', 'deploy.yml', '--repo', repo, '-f', 'environment=production'],
    { token, timeout: 60_000 }
  );
  const match = stdout.match(/https?:\/\/[^\s]+\/runs\/\d+/);
  return match ? match[0] : null;
}

export async function getRecentMergedAutoFixes({ repo, token, hoursBack = 24 }) {
  const since = new Date(Date.now() - hoursBack * 3_600_000).toISOString().slice(0, 10);
  const { stdout } = await gh(
    ['pr', 'list', '--repo', repo, '--state', 'merged', '--label', 'auto-fix', '--search', `merged:>=${since}`, '--json', 'number,mergeCommit,files', '--limit', '50'],
    { token }
  );
  return JSON.parse(stdout || '[]');
}
