// scripts/feedback-worker/lib/git-ops.mjs
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Runs `git <args...>` via execFile (argv semantics, no shell parsing).
 * Safe for arbitrary user-supplied values (commit messages, titles, etc.).
 */
async function git(args, repoPath, { timeout = 60_000, env } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: repoPath,
      timeout,
      env: env ?? { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), stderr: stderr?.trim() || '' };
  } catch (err) {
    const msg = err.stderr?.trim() || err.message;
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

export async function gitStatusPorcelain(repoPath) {
  const { stdout } = await git(['status', '--porcelain'], repoPath);
  return stdout;
}

export async function resetHard(repoPath) {
  await git(['reset', '--hard', 'HEAD'], repoPath);
  await git(['clean', '-fd'], repoPath);
}

export async function fetchOrigin(repoPath) {
  await git(['fetch', 'origin'], repoPath);
}

export async function checkoutMainFresh(repoPath, baseBranch = 'main') {
  await git(['checkout', baseBranch], repoPath);
  await git(['reset', '--hard', `origin/${baseBranch}`], repoPath);
}

export async function createBranchFromMain(repoPath, branch, baseBranch = 'main') {
  await git(['branch', '-D', branch], repoPath).catch(() => {});
  await git(['checkout', '-b', branch, `origin/${baseBranch}`], repoPath);
}

export async function configureIdentity(repoPath, name, email) {
  await git(['config', 'user.name', name], repoPath);
  await git(['config', 'user.email', email], repoPath);
}

export async function commitAll(repoPath, message) {
  await git(['add', '-A'], repoPath);
  await git(['commit', '-m', message], repoPath);
  const { stdout } = await git(['rev-parse', 'HEAD'], repoPath);
  return stdout;
}

export async function headSha(repoPath) {
  const { stdout } = await git(['rev-parse', 'HEAD'], repoPath);
  return stdout;
}

export async function filesChangedSince(repoPath, sinceSha) {
  const { stdout } = await git(['diff', '--name-only', `${sinceSha}..HEAD`], repoPath);
  return stdout ? stdout.split('\n').filter(Boolean) : [];
}

export async function diffStatSummary(repoPath, baseRef = 'origin/main') {
  const { stdout } = await git(['diff', '--shortstat', `${baseRef}..HEAD`], repoPath);
  return stdout;
}

export async function pushBranch(repoPath, branch, ghToken) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  if (ghToken) env.GH_TOKEN = ghToken;
  await git(['push', '-u', 'origin', branch], repoPath, { env });
}
