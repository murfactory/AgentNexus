import * as azdev from "azure-devops-node-api";
import * as wi from "azure-devops-node-api/interfaces/WorkItemTrackingInterfaces";

const getAzDevConnection = () => {
    const orgUrl = process.env.AZURE_DEVOPS_ORG_URL; 
    const token = process.env.AZURE_DEVOPS_TOKEN; 

    if (!orgUrl || !token) {
        console.warn("Azure DevOps credentials not set.");
        return null;
    }

    const authHandler = azdev.getPersonalAccessTokenHandler(token);
    return new azdev.WebApi(orgUrl, authHandler);
};

export class DevOpsService {
    private connection: azdev.WebApi | null;

    constructor() {
        this.connection = getAzDevConnection();
    }

    async createWorkItem(project: string, title: string, description: string, type: string = "Task") {
        if (!this.connection) throw new Error("Azure DevOps not configured");

        const witApi = await this.connection.getWorkItemTrackingApi();
        
        const patchDocument = [
            {
                op: "add",
                path: "/fields/System.Title",
                value: title,
            },
            {
                op: "add",
                path: "/fields/System.Description",
                value: description,
            }
        ];

        try {
            const workItem = await witApi.createWorkItem(
                null, 
                patchDocument, 
                project, 
                type
            );
            return workItem;
        } catch (error: any) {
            console.error("Failed to create Work Item", error);
            throw error;
        }
    }

    async getWorkItem(id: number) {
        if (!this.connection) return null;
        const witApi = await this.connection.getWorkItemTrackingApi();
        return await witApi.getWorkItem(id);
    }
}

export const devopsService = new DevOpsService();
