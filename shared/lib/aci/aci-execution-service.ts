import { ContainerInstanceManagementClient } from '@azure/arm-containerinstance';
import { DefaultAzureCredential } from '@azure/identity';
import { randomUUID } from 'crypto';
import sql from 'mssql';
import { getPool } from '../db/sql-client';
import {
    createCodeExecution,
    updateSwarmCost,
} from '../db/swarm-v2-client';
import type { ExecutionConfig } from '@/features/swarm/lib/types-v2';

// =============================================
// TYPES
// =============================================

export interface CodeExecutionRequest {
    swarmId: string;
    agentId: string;
    taskId?: string;
    language: 'python' | 'javascript' | 'shell';
    code: string;
    inputFiles?: Array<{ name: string; content: string }>;
    timeoutSeconds?: number;  // default 30, max 300
    resourceConfig?: {
        vcpu?: number;      // default 1
        memoryGb?: number;   // default 1
    };
}

export interface CodeExecutionResult {
    executionId: string;
    stdout: string;
    stderr: string;
    exitCode: number;
    outputFiles: Array<{ name: string; content_url: string }>;
    runtimeMs: number;
    estimatedCostEur: number;
}

// =============================================
// CONTAINER IMAGES
// =============================================

const CONTAINER_IMAGES: Record<string, string> = {
    python: 'mcr.microsoft.com/azureml/minimal-ubuntu22.04-py39-cpu-inference:latest',
    javascript: 'node:22-slim',
    shell: 'ubuntu:22.04',
};

/**
 * Returns the container image for the given language.
 * In production these would be custom ACR images.
 */
export function getContainerImage(language: string): string {
    const image = CONTAINER_IMAGES[language];
    if (!image) {
        throw new Error(`Unsupported language: ${language}. Supported: ${Object.keys(CONTAINER_IMAGES).join(', ')}`);
    }
    return image;
}

// =============================================
// COST CALCULATION
// =============================================

/** Azure ACI pricing (EUR per second): vCPU * 0.0000125 + memoryGb * 0.0000055 */
function calculateCost(runtimeSeconds: number, vcpu: number, memoryGb: number): number {
    return runtimeSeconds * (vcpu * 0.0000125 + memoryGb * 0.0000055);
}

// =============================================
// COST LIMIT CHECKS
// =============================================

/**
 * Checks whether the estimated execution cost stays within limits.
 * Reads the swarm workspace's execution_config and total_execution_cost_eur.
 */
export async function checkCostLimits(
    swarmId: string,
    estimatedCost: number,
    config?: ExecutionConfig,
): Promise<{ allowed: boolean; reason?: string }> {
    const maxPerExecution = config?.max_cost_per_execution_eur ?? 0.50;
    const maxPerSwarm = config?.max_cost_per_swarm_eur ?? 5.00;

    // Per-execution check (no DB needed)
    if (estimatedCost > maxPerExecution) {
        return {
            allowed: false,
            reason: `Estimated cost (${estimatedCost.toFixed(4)} EUR) exceeds per-execution limit (${maxPerExecution.toFixed(2)} EUR)`,
        };
    }

    // Per-swarm check — need current total from DB
    try {
        const pool = await getPool();
        const result = await pool.request()
            .input('id', sql.UniqueIdentifier, swarmId)
            .query('SELECT total_execution_cost_eur, execution_config FROM SwarmWorkspaces WHERE id = @id');

        const row = result.recordset[0];
        if (!row) {
            return { allowed: false, reason: `Swarm workspace ${swarmId} not found` };
        }

        const currentTotal = parseFloat(row.total_execution_cost_eur) || 0;
        // If there's an execution_config on the workspace, use its limits as override
        let workspaceConfig: ExecutionConfig | null = null;
        if (row.execution_config) {
            try {
                workspaceConfig = typeof row.execution_config === 'string'
                    ? JSON.parse(row.execution_config)
                    : row.execution_config;
            } catch { /* ignore parse errors */ }
        }

        const effectiveSwarmLimit = workspaceConfig?.max_cost_per_swarm_eur ?? maxPerSwarm;

        if (currentTotal + estimatedCost > effectiveSwarmLimit) {
            return {
                allowed: false,
                reason: `Adding ${estimatedCost.toFixed(4)} EUR would exceed swarm cost limit (current: ${currentTotal.toFixed(4)}, limit: ${effectiveSwarmLimit.toFixed(2)} EUR)`,
            };
        }
    } catch (err) {
        console.error('[ACI] Failed to check swarm cost limits:', err);
        // Fail open for DB errors so we don't block execution entirely — but log it
        return { allowed: true };
    }

    return { allowed: true };
}

// =============================================
// AZURE CLIENT HELPERS
// =============================================

function getAzureConfig() {
    const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID;
    const resourceGroup = process.env.AZURE_RESOURCE_GROUP;
    const region = process.env.AZURE_ACI_REGION || 'westeurope';

    if (!subscriptionId || !resourceGroup) {
        return null;
    }
    return { subscriptionId, resourceGroup, region };
}

function createAciClient(subscriptionId: string): ContainerInstanceManagementClient {
    return new ContainerInstanceManagementClient(
        new DefaultAzureCredential(),
        subscriptionId,
    );
}

/**
 * Generates a unique, DNS-compatible container group name.
 * Format: swarm-exec-{first8-of-swarmId}-{timestamp}
 */
function buildContainerGroupName(swarmId: string): string {
    const shortId = swarmId.replace(/-/g, '').slice(0, 8);
    return `swarm-exec-${shortId}-${Date.now()}`;
}

// =============================================
// STARTUP SCRIPT BUILDER
// =============================================

/**
 * Builds a bash startup script that:
 * 1. Decodes the user code from base64 into the appropriate file
 * 2. Optionally writes input files to /app/input/
 * 3. Executes the code
 *
 * Using base64 avoids all shell-escaping issues.
 */
function buildStartupScript(
    language: 'python' | 'javascript' | 'shell',
    code: string,
    inputFiles?: Array<{ name: string; content: string }>,
): string {
    const codeBase64 = Buffer.from(code).toString('base64');

    const fileMap: Record<string, { path: string; runner: string }> = {
        python:     { path: '/app/main.py', runner: 'python /app/main.py' },
        javascript: { path: '/app/main.js', runner: 'node /app/main.js' },
        shell:      { path: '/app/main.sh', runner: 'bash /app/main.sh' },
    };

    const { path: codePath, runner } = fileMap[language];

    const parts: string[] = [
        'mkdir -p /app/input',
        `echo '${codeBase64}' | base64 -d > ${codePath}`,
    ];

    // Write input files (also base64-encoded to avoid escaping issues)
    if (inputFiles && inputFiles.length > 0) {
        for (const file of inputFiles) {
            const fileBase64 = Buffer.from(file.content).toString('base64');
            // Sanitize filename to prevent path traversal
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            parts.push(`echo '${fileBase64}' | base64 -d > /app/input/${safeName}`);
        }
    }

    parts.push(runner);

    return parts.join(' && ');
}

// =============================================
// CONTAINER LIFECYCLE
// =============================================

/**
 * Polls the container group until it reaches a terminal state or the timeout expires.
 * Returns the final provisioning state.
 */
async function waitForContainer(
    client: ContainerInstanceManagementClient,
    resourceGroup: string,
    containerGroupName: string,
    timeoutMs: number,
): Promise<{ terminated: boolean; exitCode: number }> {
    const deadline = Date.now() + timeoutMs;
    const pollIntervalMs = 2000;

    while (Date.now() < deadline) {
        const cg = await client.containerGroups.get(resourceGroup, containerGroupName);
        const container = cg.containers?.[0];
        const instanceView = container?.instanceView;
        const currentState = instanceView?.currentState;

        if (currentState?.state === 'Terminated') {
            return {
                terminated: true,
                exitCode: currentState.exitCode ?? 1,
            };
        }

        // Wait before next poll
        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
    }

    // Timeout reached
    return { terminated: false, exitCode: -1 };
}

// =============================================
// MAIN EXECUTION
// =============================================

/**
 * Executes code in a sandboxed Azure Container Instance.
 *
 * Flow:
 * 1. Validate parameters & check cost limits
 * 2. Create an ACI container group
 * 3. Wait for container to complete (or timeout)
 * 4. Capture logs (stdout/stderr)
 * 5. Calculate cost
 * 6. Delete the container group
 * 7. Persist the result in the DB
 * 8. Update swarm cost
 */
export async function executeCode(params: CodeExecutionRequest): Promise<CodeExecutionResult> {
    const executionId = randomUUID();
    const startTime = Date.now();

    // --- Validate Azure configuration ---
    const azureConfig = getAzureConfig();
    if (!azureConfig) {
        throw new Error(
            '[ACI] Missing Azure configuration. Set AZURE_SUBSCRIPTION_ID and AZURE_RESOURCE_GROUP environment variables.',
        );
    }

    // --- Resolve defaults ---
    const language = params.language;
    const vcpu = params.resourceConfig?.vcpu ?? 1;
    const memoryGb = params.resourceConfig?.memoryGb ?? 1;
    const timeoutSeconds = Math.min(params.timeoutSeconds ?? 30, 300);

    // --- Pre-flight cost estimate (worst case: full timeout duration) ---
    const worstCaseCost = calculateCost(timeoutSeconds, vcpu, memoryGb);
    const costCheck = await checkCostLimits(params.swarmId, worstCaseCost);
    if (!costCheck.allowed) {
        throw new Error(`[ACI] Cost limit exceeded: ${costCheck.reason}`);
    }

    // --- Build container ---
    const containerGroupName = buildContainerGroupName(params.swarmId);
    const image = getContainerImage(language);
    const startupScript = buildStartupScript(language, params.code, params.inputFiles);

    const { subscriptionId, resourceGroup, region } = azureConfig;
    const client = createAciClient(subscriptionId);

    let stdout = '';
    let stderr = '';
    let exitCode = -1;
    let runtimeMs = 0;

    try {
        // --- Create container group ---
        await client.containerGroups.beginCreateOrUpdateAndWait(
            resourceGroup,
            containerGroupName,
            {
                location: region,
                osType: 'Linux',
                restartPolicy: 'Never',
                containers: [
                    {
                        name: 'executor',
                        image,
                        resources: {
                            requests: {
                                cpu: vcpu,
                                memoryInGB: memoryGb,
                            },
                        },
                        command: ['/bin/bash', '-c', startupScript],
                    },
                ],
            },
        );

        // --- Wait for completion ---
        const result = await waitForContainer(
            client,
            resourceGroup,
            containerGroupName,
            timeoutSeconds * 1000,
        );

        exitCode = result.exitCode;
        runtimeMs = Date.now() - startTime;

        // --- Capture logs ---
        try {
            const logs = await client.containers.listLogs(
                resourceGroup,
                containerGroupName,
                'executor',
            );
            stdout = logs.content ?? '';
        } catch (logErr) {
            console.warn('[ACI] Failed to retrieve container logs:', logErr);
            stderr = `Failed to retrieve logs: ${logErr instanceof Error ? logErr.message : String(logErr)}`;
        }

        if (!result.terminated) {
            stderr += '\n[ACI] Container timed out and was terminated.';
            exitCode = 124; // Standard timeout exit code
        }
    } catch (err) {
        runtimeMs = Date.now() - startTime;
        const message = err instanceof Error ? err.message : String(err);
        stderr = `[ACI] Container execution failed: ${message}`;
        exitCode = 1;
        console.error('[ACI] Container execution error:', err);
    } finally {
        // --- Cleanup: always attempt to delete the container group ---
        try {
            await client.containerGroups.beginDeleteAndWait(
                resourceGroup,
                containerGroupName,
            );
        } catch (deleteErr) {
            console.warn('[ACI] Failed to delete container group:', containerGroupName, deleteErr);
        }
    }

    // --- Calculate actual cost ---
    const runtimeSeconds = runtimeMs / 1000;
    const estimatedCostEur = calculateCost(runtimeSeconds, vcpu, memoryGb);

    // --- Persist in DB ---
    try {
        await createCodeExecution({
            swarm_id: params.swarmId,
            agent_id: params.agentId,
            task_id: params.taskId ?? null,
            language,
            source_code: params.code,
            input_files: params.inputFiles ?? null,
            stdout,
            stderr,
            exit_code: exitCode,
            output_files: null, // ACI doesn't produce downloadable output file URLs yet
            runtime_ms: runtimeMs,
            resource_config: { vcpu, memory_gb: memoryGb },
            estimated_cost_eur: estimatedCostEur,
        });

        await updateSwarmCost(params.swarmId, estimatedCostEur);
    } catch (dbErr) {
        console.error('[ACI] Failed to persist execution result:', dbErr);
        // Don't throw — the execution itself succeeded; DB persistence is best-effort
    }

    return {
        executionId,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode,
        outputFiles: [], // No output file URLs from ACI basic setup yet
        runtimeMs,
        estimatedCostEur,
    };
}
