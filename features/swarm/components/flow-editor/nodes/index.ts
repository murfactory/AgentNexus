import { AgentNode } from './agent-node';
import { DynamicPoolNode } from './dynamic-pool-node';
import { SupervisorNode } from './supervisor-node';

export { AgentNode, DynamicPoolNode, SupervisorNode };

export type { AgentNodeData } from './agent-node';
export type { DynamicPoolNodeData } from './dynamic-pool-node';
export type { SupervisorNodeData } from './supervisor-node';

export const nodeTypes = {
    agent: AgentNode,
    dynamic_pool: DynamicPoolNode,
    supervisor: SupervisorNode,
};
