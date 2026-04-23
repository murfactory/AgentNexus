'use client';

import React, { memo } from 'react';
import {
    BaseEdge,
    EdgeLabelRenderer,
    getBezierPath,
    type Edge,
    type EdgeProps,
} from '@xyflow/react';

// ---------------------
// Edge Data Type
// ---------------------

export interface StandardEdgeData {
    color?: string;
    label?: string;
    animated?: boolean;
    [key: string]: unknown;
}

// ---------------------
// StandardEdge Component
// ---------------------

function StandardEdgeComponent({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    markerEnd,
    style,
}: EdgeProps<Edge<StandardEdgeData>>) {
    const color = data?.color ?? '#64748b';
    const animated = data?.animated ?? false;
    const label = data?.label;

    const [edgePath, labelX, labelY] = getBezierPath({
        sourceX,
        sourceY,
        targetX,
        targetY,
        sourcePosition,
        targetPosition,
    });

    return (
        <>
            {/* Static base stroke */}
            <BaseEdge
                id={id}
                path={edgePath}
                markerEnd={markerEnd}
                style={{
                    stroke: color,
                    strokeOpacity: 0.3,
                    strokeWidth: 2,
                    ...style,
                }}
            />
            {/* Flowing light overlay — always on, gives the "snake" effect */}
            <path
                d={edgePath}
                fill="none"
                stroke={color}
                strokeWidth={animated ? 3 : 2}
                strokeDasharray="10 14"
                strokeLinecap="round"
                style={{
                    filter: `drop-shadow(0 0 4px ${color})`,
                    animation: `edge-snake ${animated ? '1.2s' : '2.4s'} linear infinite`,
                    opacity: animated ? 1 : 0.75,
                }}
            />

            {label && (
                <EdgeLabelRenderer>
                    <div
                        className="pointer-events-auto absolute text-[10px] font-medium text-slate-300
                            bg-[#1a1d21] border border-white/10 rounded px-1.5 py-0.5"
                        style={{
                            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
                        }}
                    >
                        {label}
                    </div>
                </EdgeLabelRenderer>
            )}
        </>
    );
}

export const StandardEdge = memo(StandardEdgeComponent);
StandardEdge.displayName = 'StandardEdge';
