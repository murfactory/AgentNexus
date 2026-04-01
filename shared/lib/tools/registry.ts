import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Tool Registry
 * Maps tool IDs (string) to LangChain Tool instances.
 */

// Placeholder for RAG Search
export const searchCodebaseTool = new DynamicStructuredTool({
    name: "search_codebase",
    description: "Search the Business Central AL codebase for relevant code snippets, documentation, or examples. Use this whenever you need to understand existing functionality or find implementation patterns.",
    schema: z.object({
        query: z.string().describe("The search query, e.g., 'How to create a sales order' or 'Table Customer'"),
    }),
    func: async ({ query }) => {
        // TODO: Integrate with existing Azure Search logic
        return `[MOCK] Results for '${query}': \n1. Customer.Table.al (Table 18) \n2. SalesHeader.Table.al (Table 36)...`;
    },
});

// Placeholder for GitHub Create Repo
export const githubCreateRepoTool = new DynamicStructuredTool({
    name: "github_create_repo",
    description: "Create a new AL-Go repository in GitHub.",
    schema: z.object({
        name: z.string().describe("Repository name"),
        description: z.string().describe("Repository description"),
    }),
    func: async ({ name, description }) => {
        return `[MOCK] Created repo '${name}' with description '${description}'`;
    },
});

// Placeholder for DevOps Work Items
export const devopsWorkItemsTool = new DynamicStructuredTool({
    name: "devops_workitems",
    description: "Search or create Azure DevOps work items.",
    schema: z.object({
        action: z.enum(["search", "create"]).describe("Action to perform"),
        title: z.string().optional().describe("Title for new work item or search query"),
    }),
    func: async ({ action, title }) => {
        return `[MOCK] DevOps action '${action}' for '${title}' completed.`;
    },
});

// Placeholder for AL Object Retrieval
export const retrieveAlObjectTool = new DynamicStructuredTool({
    name: "retrieve_al_object",
    description: "Retrieve the full source code of a specific AL object by type and name. Use this when you need to read or modify an existing Business Central object.",
    schema: z.object({
        objectType: z.enum(["table", "page", "codeunit", "report", "enum", "tableextension", "pageextension"]).describe("The AL object type"),
        objectName: z.string().describe("The name of the object, e.g., 'Customer' or 'Sales Header'"),
    }),
    func: async ({ objectType, objectName }) => {
        // TODO: Integrate with Azure AI Search or Git-based retrieval
        return `[MOCK] Full source for ${objectType} '${objectName}' would be retrieved here.`;
    },
});

// Map of all available tools
export const TOOL_REGISTRY: Record<string, DynamicStructuredTool> = {
    "search_codebase": searchCodebaseTool,
    "retrieve_al_object": retrieveAlObjectTool,
    "github_create_repo": githubCreateRepoTool,
    "devops_workitems": devopsWorkItemsTool
    // Add more tools here as they are implemented
};

export function getToolsForAgent(toolIds: string[]) {
    return toolIds.map(id => TOOL_REGISTRY[id]).filter(t => t !== undefined);
}
