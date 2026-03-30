import { githubService } from "@/shared/lib/services/github-service";

interface BuildStatus {
    status: string; // 'queued', 'in_progress', 'completed'
    conclusion: string | null; // 'success', 'failure', 'cancelled'
    runUrl: string;
    errors: string[];
}

export class BuildMonitor {
    
    /**
     * Checks the latest build for a repo and extracts errors if failed.
     */
    async checkBuild(owner: string, repo: string): Promise<BuildStatus> {
        const run = await githubService.getLatestWorkflowRun(owner, repo);
        
        if (!run) {
            return {
                status: 'unknown',
                conclusion: null,
                runUrl: '',
                errors: []
            };
        }

        const status: BuildStatus = {
            status: run.status || 'unknown',
            conclusion: run.conclusion || null,
            runUrl: run.html_url,
            errors: []
        };

        if (run.conclusion === 'failure') {
            // TODO: In a real scenario, we would download the logs using Octokit
            // const logs = await githubService.downloadLogs(owner, repo, run.id);
            // const errors = parseCompilerErrors(logs);
            
            // Mocking error extraction for now as log parsing requires streaming/zip handling
            status.errors = ["Mock Error: AL0666: Syntax error in file 'CustomerExt.al'"];
        }

        return status;
    }
}

export const buildMonitor = new BuildMonitor();
