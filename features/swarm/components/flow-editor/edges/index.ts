import { StandardEdge } from './standard-edge';
import { ConditionalEdge } from './conditional-edge';
import { LoopEdge } from './loop-edge';

export { StandardEdge, type StandardEdgeData } from './standard-edge';
export { ConditionalEdge, type ConditionalEdgeData } from './conditional-edge';
export { LoopEdge, type LoopEdgeData } from './loop-edge';

export const edgeTypes = {
    standard: StandardEdge,
    conditional: ConditionalEdge,
    loop: LoopEdge,
};
