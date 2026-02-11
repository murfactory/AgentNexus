import { Octokit } from "@octokit/rest";

// Initialize Octokit with token from environment
const getOctokit = () => {
    // Priority: New App Factory Token -> Classic GITHUB_TOKEN
    const token = process.env.GH_TOKEN_AL_APP_FACTORY || process.env.GITHUB_TOKEN;
    
    if (!token) {
        console.warn("GitHub Token (GH_TOKEN_AL_APP_FACTORY or GITHUB_TOKEN) is not set. GitHub features will be disabled.");
        return null;
    }

    const options: any = { auth: token };
    
    // Support GHE (GitHub Enterprise)
    // If we have a template URL that looks like a GHE URL, we should use its API base.
    const templateUrl = process.env.GH_AL_APP_FACTORY_TEMPLATE;
    const enterpriseUrl = process.env.AUTH_GITHUB_ENTERPRISE_URL;

    if (templateUrl && templateUrl.includes('.ghe.com')) {
        const url = new URL(templateUrl);
        options.baseUrl = `${url.protocol}//${url.host}/api/v3`;
    } else if (enterpriseUrl) {
        options.baseUrl = `${enterpriseUrl.replace(/\/$/, "")}/api/v3`;
    }

    return new Octokit(options);
};

interface FileToPush {
    path: string;
    content: string;
}

export class GitHubService {
    private octokit: Octokit | null;

    constructor() {
        this.octokit = getOctokit();
    }

    /**
     * Creates a new repository in the specified organization (or user account if org is null)
     * Supports creating from a template if specified.
     */
    async createRepository(name: string, description: string, org?: string, template?: { owner: string, repo: string }) {
        if (!this.octokit) throw new Error("GitHub Token not configured");

        try {
            let response;

            if (template) {
                // Create from template
                response = await this.octokit.repos.createUsingTemplate({
                    template_owner: template.owner,
                    template_repo: template.repo,
                    name,
                    description,
                    owner: org || undefined, // org if provided, otherwise authenticated user
                    private: true,
                });
            } else if (org) {
                 response = await this.octokit.repos.createInOrg({
                    org,
                    name,
                    description,
                    private: true, 
                    auto_init: true,
                 });
            } else {
                response = await this.octokit.repos.createForAuthenticatedUser({
                    name,
                    description,
                    private: true,
                    auto_init: true,
                });
            }
            return response.data;
        } catch (error: any) {
            console.error("GitHub Create Repo Error:", error);
            throw new Error(`Failed to create repository: ${error.message}`);
        }
    }

    /**
     * Pushes multiple files to the repository using the Git Tree API for batch commits.
     */
    async pushFiles(owner: string, repo: string, files: FileToPush[], message: string = "Initial scaffold by AI Agent 🤖") {
        if (!this.octokit) throw new Error("GitHub Token not configured.");

        const branch = 'main';

        try {
            // 1. Get latest commit SHA
            const { data: refData } = await this.octokit.git.getRef({ owner, repo, ref: `heads/${branch}` });
            const latestCommitSha = refData.object.sha;

            // 2. Create Tree
            const { data: treeData } = await this.octokit.git.createTree({
                owner,
                repo,
                base_tree: latestCommitSha,
                tree: files.map(f => ({
                    path: f.path,
                    mode: '100644',
                    type: 'blob',
                    content: f.content
                }))
            });

            // 3. Create Commit
            const { data: commitData } = await this.octokit.git.createCommit({
                owner,
                repo,
                message,
                tree: treeData.sha,
                parents: [latestCommitSha]
            });

            // 4. Update Ref
            await this.octokit.git.updateRef({
                owner,
                repo,
                ref: `heads/${branch}`,
                sha: commitData.sha
            });

            return commitData;
        } catch (error: any) {
            console.error("GitHub Push Error:", error);
            throw new Error(`Failed to push files: ${error.message}`);
        }
    }

    /**
     * Get the latest workflow run for a repository
     */
    async getLatestWorkflowRun(owner: string, repo: string) {
        if (!this.octokit) return null;

        try {
            const { data } = await this.octokit.actions.listWorkflowRunsForRepo({
                owner,
                repo,
                per_page: 1
            });
            return data.workflow_runs[0] || null;
        } catch (e) {
            console.error("Error fetching workflow runs:", e);
            return null;
        }
    }

    /**
     * Get details of a specific workflow run
     */
    async getWorkflowRun(owner: string, repo: string, runId: number) {
        if (!this.octokit) return null;

        try {
            const { data } = await this.octokit.actions.getWorkflowRun({
                owner,
                repo,
                run_id: runId
            });
            return data;
        } catch (e) {
            return null;
        }
    }
}

export const githubService = new GitHubService();
