import { BaseCheckpointSaver, Checkpoint, CheckpointTuple } from "@langchain/langgraph";
import { getPool, getSession, saveSession } from "@/shared/lib/db/sql-client";

/**
 * Azure SQL Checkpointer for LangGraph
 * Persists agent state to the 'AgentSessions' table.
 */
export class SqlCheckpointer extends BaseCheckpointSaver {
    constructor() {
        super();
    }

    /**
     * Retrieve a checkpoint from the database.
     */
    async getTuple(config: { configurable: { thread_id: string; checkpoint_id?: string } }): Promise<CheckpointTuple | undefined> {
        const sessionId = config.configurable.thread_id;
        const session = await getSession(sessionId);

        if (!session || !session.state) {
            return undefined;
        }

        try {
            const checkpoint: Checkpoint = JSON.parse(session.state);
            
            // Basic validation or migration could happen here
            return {
                config,
                checkpoint,
                metadata: {
                    source: "input", // Valid type based on error message 'input' | 'loop' | 'update' | 'fork'
                    writes: {} as any, 
                    parents: {} 
                } as any, 
                parentConfig: undefined 
            };
        } catch (e) {
            console.error("Failed to parse checkpoint state", e);
            return undefined;
        }
    }

    /**
     * List checkpoints (Not fully implemented for this MVP, usually used for time travel)
     */
     async *list(config: { configurable: { thread_id: string } }, options?: any): AsyncGenerator<CheckpointTuple> {
         // In a full implementation, we would query a CheckpointHistory table
         const final = await this.getTuple(config);
         if (final) yield final;
    }

    /**
     * Store intermediate writes (not used in this simple implementation).
     */
    async putWrites(config: { configurable: { thread_id: string; checkpoint_id: string } }, writes: any[], taskId: string): Promise<void> {
        // No-op for now
        return;
    }

    /**
     * Delete a thread (session).
     */
    async deleteThread(threadId: string): Promise<void> {
       // We handle deletion via API, but we can implement this too
       // await deleteSession(threadId);
       return;
    }

    /**
     * Save a checkpoint to the database.
     */
    async put(config: { configurable: { thread_id: string } }, checkpoint: Checkpoint, metadata: any): Promise<{ configurable: { thread_id: string; checkpoint_id: string } }> {
        const sessionId = config.configurable.thread_id;
        
        await saveSession({
            id: sessionId,
            userId: metadata?.userId || 'system',
            currentAgentId: metadata?.agentId || 'unknown',
            // Checkpointer expects JSON string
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
