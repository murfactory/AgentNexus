import simpleGit, { type SimpleGit } from 'simple-git';
import { existsSync } from 'fs';

// =============================================
// HELPERS
// =============================================

/**
 * Convert a name to a URL-safe slug.
 * Lowercased, spaces → hyphens, special chars removed, max 50 chars.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
}

/**
 * Create a simple-git instance for the given repo path with --no-pager.
 */
function getGit(repoPath: string): SimpleGit {
  return simpleGit(repoPath, { config: ['core.pager='] });
}

// =============================================
// BRANCH MANAGEMENT
// =============================================

/**
 * Initialise a swarm branch in the repository.
 *
 * - If the repo doesn't exist at `repoPath`, runs `git init`.
 * - Creates branch `swarm/{swarmId}/{slugified-swarm-name}` from `baseBranch`.
 * - Returns the full branch name.
 */
export async function initSwarmBranch(
  repoPath: string,
  swarmId: string,
  swarmName: string,
  baseBranch: string = 'main',
): Promise<string> {
  const git = getGit(repoPath);

  // Ensure the repo exists
  if (!existsSync(repoPath)) {
    await git.init();
  } else {
    const isRepo = await git.checkIsRepo();
    if (!isRepo) {
      await git.init();
    }
  }

  const branchName = `swarm/${swarmId}/${slugify(swarmName)}`;

  // Check if base branch exists; if not, create an initial commit so we have something to branch from
  const branches = await git.branchLocal();
  if (!branches.all.includes(baseBranch)) {
    // Fresh repo — create initial commit on the base branch
    await git.checkout(['-b', baseBranch]);
    await git.commit('Initial commit', [], { '--allow-empty': null });
  }

  // Create the swarm branch from the base
  if (branches.all.includes(branchName)) {
    // Branch already exists — just check it out
    await git.checkout(branchName);
  } else {
    await git.checkoutBranch(branchName, baseBranch);
  }

  return branchName;
}

// =============================================
// COMMIT OPERATIONS
// =============================================

/**
 * Stage and commit agent changes on the given branch.
 *
 * - Checks out the branch.
 * - Stages the provided files, or everything (`-A`) if none specified.
 * - Commits with a structured message including agent and swarm metadata.
 * - Returns the commit SHA.
 */
export async function commitAgentChanges(
  repoPath: string,
  branch: string,
  agentName: string,
  taskTitle: string,
  swarmName: string,
  iteration: number,
  files?: string[],
): Promise<string> {
  const git = getGit(repoPath);

  await git.checkout(branch);

  // Stage
  if (files && files.length > 0) {
    await git.add(files);
  } else {
    await git.add('-A');
  }

  // Build structured commit message
  const message = [
    `[${agentName}] ${taskTitle}`,
    '',
    `Swarm: ${swarmName}`,
    `Iteration: ${iteration}`,
  ].join('\n');

  // Commit with custom author
  const result = await git.commit(message, [], {
    '--author': `${agentName} <swarm-agent@nexus.local>`,
  });

  // result.commit contains the short SHA; retrieve the full SHA
  const sha = result.commit || '';
  if (!sha) {
    // Nothing to commit — return empty
    return '';
  }

  // Get full SHA from the short one
  const fullSha = await git.revparse(['HEAD']);
  return fullSha.trim();
}

// =============================================
// TAGGING
// =============================================

/**
 * Create an iteration tag pointing at the current HEAD of the branch.
 * Tag name: `swarm/{swarmId}/iteration-{iteration}`
 */
export async function tagIteration(
  repoPath: string,
  branch: string,
  swarmId: string,
  iteration: number,
): Promise<void> {
  const git = getGit(repoPath);

  await git.checkout(branch);

  const tagName = `swarm/${swarmId}/iteration-${iteration}`;
  await git.tag([tagName]);
}

/**
 * Create a final tag pointing at the current HEAD of the branch.
 * Tag name: `swarm/{swarmId}/final`
 */
export async function tagFinal(
  repoPath: string,
  branch: string,
  swarmId: string,
): Promise<void> {
  const git = getGit(repoPath);

  await git.checkout(branch);

  const tagName = `swarm/${swarmId}/final`;
  await git.tag([tagName]);
}

// =============================================
// DIFF / LOG / FILE OPS
// =============================================

/**
 * Get the diff between two iteration tags.
 * If `fromIteration` is 0, diffs against the base branch (i.e. the parent of the first swarm commit).
 */
export async function getIterationDiff(
  repoPath: string,
  swarmId: string,
  fromIteration: number,
  toIteration: number,
): Promise<string> {
  const git = getGit(repoPath);

  const toTag = `swarm/${swarmId}/iteration-${toIteration}`;

  if (fromIteration === 0) {
    // Diff from where the branch diverged — use the parent of the first tag
    // We find the merge-base with the first iteration tag
    const firstTag = `swarm/${swarmId}/iteration-1`;
    try {
      const mergeBase = await git.raw(['merge-base', firstTag, toTag]);
      return git.diff([mergeBase.trim(), toTag]);
    } catch {
      // Fallback: diff the full tag
      return git.diff([toTag]);
    }
  }

  const fromTag = `swarm/${swarmId}/iteration-${fromIteration}`;
  return git.diff([fromTag, toTag]);
}

/**
 * Get recent commits on the given branch.
 */
export async function getCommitLog(
  repoPath: string,
  branch: string,
  maxCount: number = 50,
): Promise<Array<{ sha: string; message: string; author: string; date: string }>> {
  const git = getGit(repoPath);

  const log = await git.log({
    maxCount,
    from: branch,
  });

  return log.all.map((entry) => ({
    sha: entry.hash,
    message: entry.message,
    author: entry.author_name,
    date: entry.date,
  }));
}

/**
 * List all tracked files on the given branch.
 */
export async function getFileTree(
  repoPath: string,
  branch: string,
): Promise<string[]> {
  const git = getGit(repoPath);

  const result = await git.raw(['ls-tree', '-r', '--name-only', branch]);
  return result
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
}

/**
 * Read the content of a file at HEAD of the given branch.
 */
export async function getFileContent(
  repoPath: string,
  branch: string,
  filePath: string,
): Promise<string> {
  const git = getGit(repoPath);

  return git.show([`${branch}:${filePath}`]);
}

/**
 * Generic diff between any two refs (branches, tags, SHAs).
 */
export async function getDiff(
  repoPath: string,
  fromRef: string,
  toRef: string,
): Promise<string> {
  const git = getGit(repoPath);

  return git.diff([fromRef, toRef]);
}
