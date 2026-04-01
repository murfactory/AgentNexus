import { BaseCheckpointSaver, Checkpoint, CheckpointTuple } from "@langchain/langgraph";
import { getPool, getSession, saveSession } from "@/shared/lib/db/sql-client";
import sql from "mssql";

/**
 * Azure SQL Checkpointer for LangGraph
 * Persists agent state to the 'AgentSessions' table.
 */
export class SqlCheckpointer extends BaseCheckpointSaver {
    constructor() {
        super();
    }

    async getTuple(config: { configurable: { thread_id: string; checkpoint_id?: string } }): Promise<CheckpointTuple | undefined> {
        const sessionId = config.configurable.thread_id;

        try {
            const session = await getSession(sessionId);
            if (!session || !session.state) return undefined;

            const checkpoint: Checkpoint = JSON.parse(session.state);

            return {
                config,
                checkpoint,
                metadata: {
                    source: "input",
                    writes: {} as any,
                    parents: {}
                } as any,
                parentConfig: undefined
            };
        } catch (e) {
            console.error("[SqlCheckpointer] Failed to load checkpoint:", e);
            return undefined;
        }
    }

    async *list(config: { configurable: { thread_id: string } }, options?: any): AsyncGenerator<CheckpointTuple> {
        const tuple = await this.getTuple(config);
        if (tuple) yield tuple;
    }

    async putWrites(config: { configurable: { thread_id: string; checkpoint_id: string } }, writes: any[], taskId: string): Promise<void> {
        // Intermediate writes are not persisted in this implementation.
        // Full state is saved via put() after each graph step.
    }

    async deleteThread(threadId: string): Promise<void> {
        const pool = await getPool();
        await pool.request()
            .input('id', sql.NVarChar, threadId)
            .query("DELETE FROM AgentSessions WHERE id = @id");
    }

    async put(config: { configurable: { thread_id: string } }, checkpoint: Checkpoint, metadata: any): Promise<{ configurable: { thread_id: string; checkpoint_id: string } }> {
        const sessionId = config.configurable.thread_id;

        await saveSession({
            id: sessionId,
            userId: metadata?.userId || 'system',
            currentAgentId: metadata?.agentId || 'orchestrator',
            state: JSON.stringify(checkpoint),
            updatedAt: new Date()
        });

        return {
            configurable: {
                thread_id: sessionId,
                checkpoint_id: checkpoint.id
            }
        };
    }
}
