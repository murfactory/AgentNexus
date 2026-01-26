import { telemetry } from "./telemetry";

export class AgentMetrics {
    
    trackExecution(agentId: string, durationMs: number, success: boolean, tokensUsed?: number) {
        telemetry.trackEvent("AgentExecution", {
            agentId,
            durationMs,
            success,
            tokensUsed
        });
    }

    trackToolUsage(toolName: string, agentId: string) {
        telemetry.trackEvent("ToolUsage", {
            toolName,
            agentId
        });
    }
}

export const agentMetrics = new AgentMetrics();
