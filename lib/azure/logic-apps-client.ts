import axios from 'axios';

interface LogicAppTriggerPayload {
    workflowName: string;
    data: any;
}

export class LogicAppsClient {
    private callbackUrl: string;

    constructor() {
        this.callbackUrl = process.env.AZURE_LOGIC_APPS_CALLBACK_URL || "";
    }

    /**
     * Triggers a Logic App workflow via HTTP POST.
     * Note: In a real scenario, you might have different URLs for different workflows,
     * or a single router Logic App.
     */
    async triggerWorkflow(workflowName: string, data: any): Promise<boolean> {
        if (!this.callbackUrl) {
            console.warn("[LogicApps] No Callback URL configured. Skipping trigger.");
            return false;
        }

        try {
            console.log(`[LogicApps] Triggering workflow '${workflowName}'...`);
            await axios.post(this.callbackUrl, {
                workflow: workflowName,
                timestamp: new Date().toISOString(),
                payload: data
            });
            return true;
        } catch (error: any) {
            console.error(`[LogicApps] Failed to trigger workflow: ${error.message}`);
            return false;
        }
    }
}

export const logicApps = new LogicAppsClient();
