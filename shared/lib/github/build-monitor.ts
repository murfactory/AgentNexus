import { githubService } from "@/shared/lib/services/github-service";

interface BuildStatus {
    status: string;
    conclusion: string | null;
    runUrl: string;
    errors: string[];
}

export class BuildMonitor {
    async checkBuild(owner: string, repo: string): Promise<BuildStatus> {
        const run = await githubService.getLatestWorkflowRun(owner, repo);

        if (!run) {
            return { status: 'unknown', conclusion: null, runUrl: '', errors: [] };
        }

        const status: BuildStatus = {
            status: run.status || 'unknown',
            conclusion: run.conclusion || null,
            runUrl: run.html_url,
            errors: []
        };

        if (run.conclusion === 'failure') {
            const logs = await githubService.downloadWorkflowLogs(owner, repo, run.id);
            status.errors = this.parseCompilerErrors(logs);
        }

        return status;
    }

    private parseCompilerErrors(logs: string): string[] {
        if (!logs) return ['Build failed but logs could not be retrieved'];

        const errors: string[] = [];
        const pattern = /(.+?\.\w+)\((\d+),(\d+)\):\s*error\s+(AL\d+):\s*(.+)/g;
        let match;
        while ((match = pattern.exec(logs)) !== null) {
            errors.push(`${match[1]}(${match[2]},${match[3]}): error ${match[4]}: ${match[5]}`);
        }

        if (errors.length === 0 && logs.includes('error')) {
            const lines = logs.split('\n').filter(l => /error/i.test(l) && !l.includes('##['));
            errors.push(...lines.slice(0, 10));
        }

        return errors.length > 0 ? errors : ['Build failed — check GitHub Actions logs for details'];
    }
}

export const buildMonitor = new BuildMonitor();
