'use client';

import React, { memo } from 'react';
import {
    BaseEdge,
    EdgeLabelRenderer,
    getSmoothStepPath,
    type Edge,
    type EdgeProps,
} from '@xyflow/react';
import { RefreshCcw } from 'lucide-react';

// ---------------------
// Edge Data Type
// ---------------------

export interface LoopEdgeData {
    color?: string;
    label?: string;
    iteration_info?: string; // e.g. "2/5"
    [key: string]: unknown;
}

// ---------------------
// Custom loop path builder
// ---------------------

/**
 * Creates a path that curves outward and upward to visually represent
 * a loop-back connection against the default top-down flow.
 * When source is below target (loop back), the path swings out to the right.
 * When they're at the same Y or source is above, falls back to getSmoothStepPath.
 */
function buildLoopPath(
    sourceX: number,
    sourceY: number,
    targetX: number,
    targetY: number,
): [string, number, number] {
    const isLoopBack = sourceY >= targetY - 20;

    if (isLoopBack) {
        // Curve out to the right and loop back upward
        const offsetX = Math.max(80, Math.abs(targetY - sourceY) * 0.5);
        const midY = (sourceY + targetY) / 2;

        const path = `M ${sourceX} ${sourceY}
            C ${sourceX + offsetX} ${sourceY},
              ${targetX + offsetX} ${targetY},
              ${targetX} ${targetY}`;

        const labelX = Math.max(sourceX, targetX) + offsetX * 0.6;
        const labelY = midY;

        return [path, labelX, labelY];
    }

    // Fallback: not a loop-back, just return a simple path
    const midY = (sourceY + targetY) / 2;
    const path = `M ${sourceX} ${sourceY} C ${sourceX} ${midY}, ${targetX} ${midY}, ${targetX} ${targetY}`;
    return [path, (sourceX + targetX) / 2, midY];
}

// ---------------------
// LoopEdge Component
// ---------------------

function LoopEdgeComponent({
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
}: EdgeProps<Edge<LoopEdgeData>>) {
    const color = data?.color ?? '#f97316';
    const label = data?.label;
    const iterationInfo = data?.iteration_info;

    // Try getSmoothStepPath first for cases where it works well,
    // use custom loop path for loop-back scenarios
    const isLoopBack = sourceY >= targetY - 20;

    let edgePath: string;
    let labelX: number;
    let labelY: number;

    if (isLoopBack) {
        [edgePath, labelX, labelY] = buildLoopPath(sourceX, sourceY, targetX, targetY);
    } else {
        [edgePath, labelX, labelY] = getSmoothStepPath({
            sourceX,
            sourceY,
            targetX,
            targetY,
            sourcePosition,
            targetPosition,
            borderRadius: 16,
        });
    }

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
                strokeDasharray="10 14"
                strokeLinecap="round"
                style={{
                    filter: `drop-shadow(0 0 4px ${color})`,
                    animation: 'edge-snake 2s linear infinite',
                    opacity: 0.85,
                }}
            />

            <EdgeLabelRenderer>
                <div
                    className="pointer-events-auto absolute flex items-center gap-1.5"
                    style={{
                        transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
                    }}
                >
                    {/* Loop icon */}
                    <div
                        className="flex items-center justify-center w-5 h-5 rounded-full"
                        style={{
                            backgroundColor: 'rgba(249, 115, 22, 0.15)',
                            border: '1px solid rgba(249, 115, 22, 0.3)',
                        }}
                    >
                        <RefreshCcw className="w-3 h-3" style={{ color }} />
                    </div>

                    {/* Label + iteration info badge */}
                    {(label || iterationInfo) && (
                        <div
                            className="text-[10px] font-medium rounded px-1.5 py-0.5"
                            style={{
                                backgroundColor: '#1a1d21',
                                color,
                                border: '1px solid rgba(249, 115, 22, 0.3)',
                            }}
                        >
                            {label}
                            {label && iterationInfo && ' '}
                            {iterationInfo && (
                                <span className="opacity-70">{iterationInfo}</span>
                            )}
                        </div>
                    )}
                </div>
            </EdgeLabelRenderer>
        </>
    );
}

export const LoopEdge = memo(LoopEdgeComponent);
LoopEdge.displayName = 'LoopEdge';
