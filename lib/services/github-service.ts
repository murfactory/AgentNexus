import { Octokit } from "@octokit/rest";

// Initialize Octokit with token from environment
const getOctokit = () => {
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
        console.warn("GITHUB_TOKEN is not set. GitHub features will be disabled.");
        return null;
    }

    const options: any = { auth: token };
    const enterpriseUrl = process.env.AUTH_GITHUB_ENTERPRISE_URL;
    if (enterpriseUrl) {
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
     * Pushes multiple files to the repository (simplistic approach: one commit per file or using tree API)
     * For efficiency, we should use the Git Tree API for batch commits.
     */
    async pushFiles(owner: string, repo: string, files: FileToPush[], message: string = "Initial commit from AgentNexus") {
        if (!this.octokit) throw new Error("GitHub Token not configured");
        
        // 1. Get reference to HEAD
        const ref = await this.octokit.git.getRef({
            owner,
            repo,
            ref: "heads/main", // or master depending on default
        }).catch(() => null); // Handle case where repo is empty?

        // If repo is empty and auto_init wasn't used, this might fail. We assume auto_init=true.
        if (!ref) throw new Error("Repository HEAD not found. Ensure repo is initialized.");

        const latestCommitSha = ref.data.object.sha;

        // 2. Create Blobs
        const treeItems = [];
        for (const file of files) {
            const blob = await this.octokit.git.createBlob({
                owner,
                repo,
                content: file.content,
                encoding: "utf-8",
            });
            
            treeItems.push({
                path: file.path,
                mode: "100644", // file mode
                type: "blob",
                sha: blob.data.sha,
            } as const);
        }

        // 3. Create Tree
        const tree = await this.octokit.git.createTree({
            owner,
            repo,
            base_tree: latestCommitSha,
            tree: treeItems,
        });

        // 4. Create Commit
        const commit = await this.octokit.git.createCommit({
            owner,
            repo,
            message,
            tree: tree.data.sha,
            parents: [latestCommitSha],
        });

        // 5. Update Reference
        await this.octokit.git.updateRef({
            owner,
            repo,
            ref: "heads/main",
            sha: commit.data.sha,
        });

        return commit.data;
    }

    /**
     * Checks the status of the latest workflow run
     */
    async getLatestBuildStatus(owner: string, repo: string) {
        if (!this.octokit) return null;

        const runs = await this.octokit.actions.listWorkflowRunsForRepo({
            owner,
            repo,
            per_page: 1,
        });

        if (runs.data.total_count === 0) return null;

        return runs.data.workflow_runs[0];
    }
}

export const githubService = new GitHubService();
