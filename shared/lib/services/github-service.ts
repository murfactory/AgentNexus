import { Octokit } from 'octokit';

/**
 * GitHub Service – class-based singleton for repository operations.
 * Used by Factory, Agents, and Build Monitor.
 */
class GitHubService {
  private getOctokit(): Octokit {
    const token = process.env.GITHUB_TOKEN || process.env.AUTH_GITHUB_TOKEN;
    if (!token) throw new Error('GITHUB_TOKEN not configured');
    const opts: any = { auth: token };
    if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
      opts.baseUrl = `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, '')}/api/v3`;
    }
    return new Octokit(opts);
  }

  async createRepository(
    name: string,
    description: string,
    organization?: string,
    template?: { owner: string; repo: string }
  ) {
    const octokit = this.getOctokit();

    if (template) {
      await octokit.rest.repos.createUsingTemplate({
        template_owner: template.owner,
        template_repo: template.repo,
        name,
        owner: organization || (await octokit.rest.users.getAuthenticated()).data.login,
        description,
        include_all_branches: false,
        private: false,
      });
      await new Promise(r => setTimeout(r, 2000));
      const owner = organization || (await octokit.rest.users.getAuthenticated()).data.login;
      const { data } = await octokit.rest.repos.get({ owner, repo: name });
      return data;
    }

    if (organization) {
      const { data } = await octokit.rest.repos.createInOrg({ org: organization, name, description, auto_init: true });
      return data;
    }
    const { data } = await octokit.rest.repos.createForAuthenticatedUser({ name, description, auto_init: true });
    return data;
  }

  async pushFiles(owner: string, repo: string, files: Array<{ path: string; content: string }>, message: string, branch: string = 'main') {
    const octokit = this.getOctokit();
    for (const file of files) {
      let sha: string | undefined;
      try {
        const { data } = await octokit.rest.repos.getContent({ owner, repo, path: file.path, ref: branch });
        if (!Array.isArray(data) && data.type === 'file') sha = data.sha;
      } catch { /* file doesn't exist yet */ }

      await octokit.rest.repos.createOrUpdateFileContents({
        owner,
        repo,
        path: file.path,
        message: `${message} - ${file.path}`,
        content: Buffer.from(file.content).toString('base64'),
        branch,
        ...(sha ? { sha } : {}),
      });
    }
  }

  async getLatestWorkflowRun(owner: string, repo: string, branch?: string) {
    const octokit = this.getOctokit();
    try {
      const { data } = await octokit.rest.actions.listWorkflowRunsForRepo({
        owner,
        repo,
        per_page: 1,
        ...(branch ? { branch } : {}),
      });
      return data.workflow_runs[0] || null;
    } catch {
      return null;
    }
  }

  async listRecentCommits(owner: string, repo: string, sha: string, perPage = 5): Promise<Array<{ sha: string; message: string; authorDate: string }>> {
    const octokit = this.getOctokit();
    try {
      const { data } = await octokit.rest.repos.listCommits({ owner, repo, sha, per_page: perPage });
      return data.map(c => ({
        sha: c.sha,
        message: c.commit.message,
        authorDate: c.commit.author?.date || "",
      }));
    } catch {
      return [];
    }
  }

  async getWorkflowRun(owner: string, repo: string, run_id: number): Promise<{ id: number; createdAt: string; status: string } | null> {
    const octokit = this.getOctokit();
    try {
      const { data } = await octokit.rest.actions.getWorkflowRun({ owner, repo, run_id });
      return { id: data.id, createdAt: data.created_at, status: data.status || "" };
    } catch {
      return null;
    }
  }

  async createBranchFromMain(owner: string, repo: string, branch: string): Promise<void> {
    const octokit = this.getOctokit();
    const { data: main } = await octokit.rest.git.getRef({ owner, repo, ref: 'heads/main' });
    await octokit.rest.git.createRef({ owner, repo, ref: `refs/heads/${branch}`, sha: main.object.sha });
  }

  async mergeBranch(owner: string, repo: string, head: string, base: string, method: 'squash' | 'merge' | 'rebase'): Promise<void> {
    const octokit = this.getOctokit();
    const { data: pr } = await octokit.rest.pulls.create({
      owner,
      repo,
      head,
      base,
      title: `Merge ${head} into ${base}`,
      body: 'Automated merge by AL App Factory.',
    });
    await octokit.rest.pulls.merge({ owner, repo, pull_number: pr.number, merge_method: method });
  }

  async downloadWorkflowLogs(owner: string, repo: string, runId: number): Promise<string> {
    const octokit = this.getOctokit();
    try {
      const jobs = await octokit.rest.actions.listJobsForWorkflowRun({ owner, repo, run_id: runId });
      const failedJob = jobs.data.jobs.find(j => j.conclusion === 'failure');
      if (!failedJob) return '';

      const logResponse = await octokit.rest.actions.downloadJobLogsForWorkflowRun({
        owner,
        repo,
        job_id: failedJob.id,
      });
      return typeof logResponse.data === 'string' ? logResponse.data : '';
    } catch (e) {
      console.error('Failed to download workflow logs:', e);
      return '';
    }
  }

  async createBranch(owner: string, repo: string, branchName: string): Promise<void> {
    const octokit = this.getOctokit();
    const { data: ref } = await octokit.rest.git.getRef({ owner, repo, ref: 'heads/main' });
    await octokit.rest.git.createRef({
      owner,
      repo,
      ref: `refs/heads/${branchName}`,
      sha: ref.object.sha,
    });
  }

  async createPullRequest(owner: string, repo: string, title: string, body: string, head: string, base: string = 'main') {
    const octokit = this.getOctokit();
    const { data } = await octokit.rest.pulls.create({ owner, repo, title, body, head, base });
    return data;
  }

  async pushFilesToBranch(owner: string, repo: string, branch: string, files: Array<{ path: string; content: string }>, message: string) {
    const octokit = this.getOctokit();
    for (const file of files) {
      let sha: string | undefined;
      try {
        const { data } = await octokit.rest.repos.getContent({ owner, repo, path: file.path, ref: branch });
        if (!Array.isArray(data) && data.type === 'file') sha = data.sha;
      } catch { /* file doesn't exist yet */ }

      await octokit.rest.repos.createOrUpdateFileContents({
        owner, repo,
        path: file.path,
        message: `${message} - ${file.path}`,
        content: Buffer.from(file.content).toString('base64'),
        branch,
        ...(sha ? { sha } : {}),
      });
    }
  }

  async listOrgRepos(org: string): Promise<any[]> {
    const octokit = this.getOctokit();
    const { data } = await octokit.rest.repos.listForOrg({ org, per_page: 100, sort: 'pushed' });
    return data;
  }

  async getFileContentSafe(owner: string, repo: string, path: string): Promise<string | null> {
    try {
      const octokit = this.getOctokit();
      const { data } = await octokit.rest.repos.getContent({ owner, repo, path });
      if (Array.isArray(data) || !('content' in data)) return null;
      return Buffer.from(data.content, 'base64').toString('utf-8');
    } catch {
      return null;
    }
  }

  async downloadWorkflowArtifactZip(
    owner: string,
    repo: string,
    runId: number
  ): Promise<{ data: Buffer; artifactName: string } | null> {
    const octokit = this.getOctokit();
    const { data: list } = await octokit.rest.actions.listWorkflowRunArtifacts({ owner, repo, run_id: runId });
    const artifact = list.artifacts.find(a => /Apps/i.test(a.name)) || list.artifacts[0];
    if (!artifact) return null;
    const res = await octokit.rest.actions.downloadArtifact({
      owner,
      repo,
      artifact_id: artifact.id,
      archive_format: 'zip',
    });
    const buf = Buffer.isBuffer(res.data) ? res.data : Buffer.from(res.data as ArrayBuffer);
    return { data: buf, artifactName: artifact.name };
  }
}

export const githubService = new GitHubService();

/**
 * GitHub Service for AL-Architect
 *
 * Handles GitHub repository creation and file operations for AL-Go projects.
 */

/**
 * AL-Go template repository
 * This is the official AL-Go template for Business Central extensions
 */
const AL_GO_TEMPLATE_REPO = 'microsoft/AL-Go';

/**
 * Create a new GitHub repository with AL-Go template and generated AL code
 * 
 * @param repoName - Name for the new repository
 * @param alCode - Generated AL code to add to the repository
 * @param description - Optional description for the repository
 * @returns Repository URL and details
 */
export interface GitHubConfig {
  token: string;
  baseUrl?: string;
  owner?: string; // Default owner/org
}

export async function createALRepo(
  repoName: string,
  alCode: string,
  description?: string,
  config?: GitHubConfig
): Promise<{
  success: boolean;
  url?: string;
  error?: string;
}> {
  try {
    // Get GitHub token from config or environment
    const token = config?.token || process.env.GITHUB_TOKEN;
    // For GHE, the username might not be as relevant if we interact via Org, but good to have fallback
    // If config.owner is provided, use that as target

    if (!token) {
      return {
        success: false,
        error: 'GitHub token not configured',
      };
    }

    // Initialize Octokit
    // For GHE, baseUrl should be https://hostname/api/v3
    const octokitOptions: any = { auth: token };

    if (config?.baseUrl) {
      octokitOptions.baseUrl = config.baseUrl;
    } else if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
      // Auto-detect GHE from env
      octokitOptions.baseUrl = `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3`;
    }

    const octokit = new Octokit(octokitOptions);

    // Determine owner:
    // 1. Configured owner (e.g. Organization)
    // 2. Authenticated User
    let owner = config?.owner;

    // If no owner specified, get the current authenticated user
    if (!owner) {
      const user = await octokit.rest.users.getAuthenticated();
      owner = user.data.login;
    }

    // Create repository
    // If owner is different from authenticated user, we might need to create in Org
    let createRepoResponse;

    // Create repository using AL-Go-PTE template
    const templateOwner = 'microsoft';
    const templateRepo = 'AL-Go-PTE'; // Per-Tenant Extension template

    await octokit.rest.repos.createUsingTemplate({
      template_owner: templateOwner,
      template_repo: templateRepo,
      name: repoName,
      owner: owner, // Target owner (User or Org)
      description: description || 'Business Central App generated by AL-Architect',
      include_all_branches: false,
      private: false // Public for now to avoid billing issues, change if requested
    });

    const repoUrl = `https://github.com/${owner}/${repoName}`;
    const actualOwner = owner;
    const actualRepo = repoName;

    // Wait a brief moment for GitHub to propagate the repo creation
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Create the AL files in the repository
    // AL-Go-PTE usually expects the app source in the root or a 'App' folder if configured.
    // We will place them in 'App' folder for better structure.
    const files = parseALCodeToFiles(alCode);

    for (const file of files) {
      // Adjust path to be inside 'App' folder if it starts with AL/
      const filePath = file.path.startsWith('AL/') ? file.path.replace('AL/', 'App/') : `App/${file.path}`;

      await octokit.rest.repos.createOrUpdateFileContents({
        owner: actualOwner,
        repo: actualRepo,
        path: filePath,
        message: `Add ${file.name}`,
        content: Buffer.from(file.content).toString('base64'),
      });
    }

    return {
      success: true,
      url: repoUrl,
    };
  } catch (error) {
    console.error('Error creating GitHub repository:', error);

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create repository',
    };
  }
}

/**
 * Parse AL code into individual files
 * 
 * @param alCode - Combined AL code with file comments
 * @returns Array of file objects with path, name, and content
 */
function parseALCodeToFiles(alCode: string): Array<{
  path: string;
  name: string;
  content: string;
}> {
  const files: Array<{ path: string; name: string; content: string }> = [];

  // Split by file comments
  const filePattern = /\/\/ File:\s*(.+\.al)\s*\n([\s\S]*?)(?=\/\/ File:|$)/g;
  let match;

  while ((match = filePattern.exec(alCode)) !== null) {
    const fileName = match[1].trim();
    const content = match[2].trim();

    // Create AL folder structure
    const path = `AL/${fileName}`;

    files.push({
      path,
      name: fileName,
      content,
    });
  }

  // If no file comments found, treat entire code as a single file
  if (files.length === 0 && alCode.trim()) {
    files.push({
      path: 'AL/Table50100.ALAExtension.al',
      name: 'Table50100.ALAExtension.al',
      content: alCode.trim(),
    });
  }

  return files;
}

/**
 * Create AL-Go workflow configuration
 * 
 * @param octokit - Octokit instance
 * @param owner - Repository owner
 * @param repo - Repository name
 */
async function createALGoWorkflow(
  octokit: Octokit,
  owner: string,
  repo: string
): Promise<void> {
  const workflowContent = `name: AL-Go Build

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  workflow_dispatch:

jobs:
  build:
    runs-on: windows-latest
    
    steps:
    - name: Checkout
      uses: actions/checkout@v4
      
    - name: Download AL-Go Actions
      run: |
        $url = "https://raw.githubusercontent.com/microsoft/AL-Go/main/Scripts/DownloadAL-GoActions.ps1"
        $script = [System.Net.WebClient]::new().DownloadString($url)
        Invoke-Expression -Command $script
      shell: pwsh
      
    - name: Build
      uses: microsoft/AL-Go@main
      with:
        type: 'Build'
        buildMode: 'Default'
`;

  try {
    await octokit.rest.repos.createOrUpdateFileContents({
      owner,
      repo,
      path: '.github/workflows/build.yml',
      message: 'Add AL-Go build workflow',
      content: Buffer.from(workflowContent).toString('base64'),
    });
  } catch (error) {
    console.error('Error creating AL-Go workflow:', error);
    // Don't fail the entire operation if workflow creation fails
  }
}

/**
 * Generate a unique repository name based on the prompt
 * 
 * @param prompt - User's prompt
 * @returns Generated repository name
 */
export function generateRepoName(prompt: string): string {
  // Extract keywords from prompt
  const keywords = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .slice(0, 3);

  const baseName = keywords.length > 0 ? keywords.join('-') : 'ala-extension';
  const timestamp = Date.now().toString().slice(-4);

  return `ala-${baseName}-${timestamp}`;
}
