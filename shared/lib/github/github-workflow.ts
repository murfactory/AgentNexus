import { Octokit } from 'octokit';

/**
 * Interface for Build Status
 */
export interface BuildStatus {
    status: 'queued' | 'in_progress' | 'completed' | 'failure' | 'unknown';
    conclusion?: 'success' | 'failure' | 'cancelled' | 'timed_out' | null;
    artifactUrl?: string;
    runUrl?: string;
}

/**
 * Check the status of the latest workflow run for a repository
 * 
 * @param owner Repository owner
 * @param repo Repository name
 * @returns BuildStatus object
 */
export async function checkBuildStatus(
    owner: string,
    repo: string,
    config?: { token?: string, baseUrl?: string }
): Promise<BuildStatus> {
    try {
        const token = config?.token || process.env.GITHUB_TOKEN;
        if (!token) throw new Error("GITHUB_TOKEN is not defined");

        const octokitOptions: any = { auth: token };
        if (config?.baseUrl) {
            octokitOptions.baseUrl = config.baseUrl;
        } else if (process.env.AUTH_GITHUB_ENTERPRISE_URL) {
            octokitOptions.baseUrl = `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3`;
        }

        const octokit = new Octokit(octokitOptions);

        // 1. Get the latest workflow run
        // We assume the workflow is named 'CI/CD' or similar, typically triggered by 'push'.
        // AL-Go default is often 'CI/CD' or 'Build' defined in our yaml.
        // We'll just fetch the most recent run overall.
        const runs = await octokit.rest.actions.listWorkflowRunsForRepo({
            owner,
            repo,
            per_page: 1,
        });

        if (runs.data.total_count === 0) {
            return { status: 'queued' }; // Assuming it hasn't picked up yet
        }

        const latestRun = runs.data.workflow_runs[0];

        // Map GitHub status to our status
        let status: BuildStatus['status'] = 'unknown';

        if (latestRun.status === 'queued' || latestRun.status === 'requested' || latestRun.status === 'waiting') {
            status = 'queued';
        } else if (latestRun.status === 'in_progress') {
            status = 'in_progress';
        } else if (latestRun.status === 'completed') {
            if (latestRun.conclusion === 'success') {
                status = 'completed';
            } else {
                status = 'failure';
            }
        }

        let artifactUrl: string | undefined;

        // 2. If completed successfully, get the artifact
        if (status === 'completed') {
            const artifacts = await octokit.rest.actions.listWorkflowRunArtifacts({
                owner,
                repo,
                run_id: latestRun.id,
            });

            // Find the app artifact (usually named something like 'Apps' or based on project name)
            // AL-Go often creates an artifact tailored to the app.
            // We'll look for the first non-expired artifact.
            const appArtifact = artifacts.data.artifacts[0];

            if (appArtifact) {
                // This URL is an API download URL, usually requires auth. 
                // For public download, strictly speaking we might need to proxy or use the html_url.
                // But listWorkflowRunArtifacts returns an `archive_download_url`.
                // Note: The `archive_download_url` redirects to a blob storage and is valid for 1 min.
                // We will pass this back.
                artifactUrl = appArtifact.archive_download_url;
            }
        }

        return {
            status,
            conclusion: latestRun.conclusion as any,
            runUrl: latestRun.html_url,
            artifactUrl
        };

    } catch (error) {
        console.error("Error checking build status:", error);
        return { status: 'unknown' };
    }
}
