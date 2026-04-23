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

export interface ConditionalEdgeData {
    color?: string;
    label?: string;
    condition_type?: 'approval' | 'rejection' | string;
    [key: string]: unknown;
}

// ---------------------
// Condition colors
// ---------------------

function getConditionColor(conditionType?: string): string {
    switch (conditionType) {
        case 'approval':
            return '#34d399'; // emerald
        case 'rejection':
            return '#f97316'; // orange
        default:
            return '#64748b'; // slate
    }
}

function getConditionBorderColor(conditionType?: string): string {
    switch (conditionType) {
        case 'approval':
            return 'rgba(52, 211, 153, 0.3)';
        case 'rejection':
            return 'rgba(249, 115, 22, 0.3)';
        default:
            return 'rgba(255, 255, 255, 0.1)';
    }
}

// ---------------------
// ConditionalEdge Component
// ---------------------

function ConditionalEdgeComponent({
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
}: EdgeProps<Edge<ConditionalEdgeData>>) {
    const conditionType = data?.condition_type;
    const color = data?.color ?? getConditionColor(conditionType);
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
            {/* Flowing light overlay */}
            <path
                d={edgePath}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeDasharray="8 12"
                strokeLinecap="round"
                style={{
                    filter: `drop-shadow(0 0 4px ${color})`,
                    animation: 'edge-snake 2s linear infinite',
                    opacity: 0.85,
                }}
            />

            {label && (
                <EdgeLabelRenderer>
                    <div
                        className="pointer-events-auto absolute text-[10px] font-medium rounded px-2 py-0.5"
                        style={{
                            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
                            backgroundColor: '#1a1d21',
                            color: getConditionColor(conditionType),
                            border: `1px solid ${getConditionBorderColor(conditionType)}`,
                        }}
                    >
                        {label}
                    </div>
                </EdgeLabelRenderer>
            )}
        </>
    );
}

export const ConditionalEdge = memo(ConditionalEdgeComponent);
ConditionalEdge.displayName = 'ConditionalEdge';
