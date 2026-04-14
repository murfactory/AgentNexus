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
            <BaseEdge
                id={id}
                path={edgePath}
                markerEnd={markerEnd}
                style={{
                    stroke: color,
                    strokeWidth: 2,
                    ...(animated
                        ? {
                              strokeDasharray: '8 4',
                              animation: 'edge-dash-flow 0.6s linear infinite',
                          }
                        : {}),
                    ...style,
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
