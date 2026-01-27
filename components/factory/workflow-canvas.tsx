"use client";

import React, { useCallback, useRef, useState } from 'react';
import {
    ReactFlow,
    addEdge,
    useNodesState,
    useEdgesState,
    Controls,
    Background,
    MiniMap,
    Connection,
    Edge,
    useReactFlow,
    BackgroundVariant,
    MarkerType
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ActionNode } from './nodes/action-node';
import { AgentNode } from './nodes/agent-node';

const initialNodes: any[] = [];
const getId = () => `dndnode_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

const nodeTypes = {
    agent: AgentNode,
    action: ActionNode,
    trigger: ActionNode, // Using ActionNode for triggers initially
    logic_router: ActionNode,
    
    // Microsoft Integration Types
    ms_devops: ActionNode,
    ms_business_central: ActionNode,
    ms_github: ActionNode,
    ms_word: ActionNode,
    ms_excel: ActionNode,
    ms_outlook: ActionNode,
    ms_teams: ActionNode,
    ms_sharepoint: ActionNode,
    ms_planner: ActionNode,
    response: ActionNode,
    ms_code: ActionNode,
    split_in_batches: ActionNode,
    binary_to_json: ActionNode
};

export function WorkflowCanvas({ onNodeSelect, onNodeDoubleClick }: { onNodeSelect: (node: any) => void, onNodeDoubleClick?: (node: any) => void }) {
    const reactFlowWrapper = useRef<HTMLDivElement>(null);
    const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);
    const { screenToFlowPosition } = useReactFlow();

    const onConnect = useCallback(
        (params: Connection) => setEdges((eds) => addEdge(params, eds)),
        [setEdges],
    );

    const onDragOver = useCallback((event: React.DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
    }, []);

    const onDrop = useCallback(
        (event: React.DragEvent) => {
            event.preventDefault();

            if (!reactFlowWrapper.current) return;

            const type = event.dataTransfer.getData('application/reactflow');
            const dataStr = event.dataTransfer.getData('application/reactflow-data');
            
            if (typeof type === 'undefined' || !type) {
                return;
            }

            const data = dataStr ? JSON.parse(dataStr) : {};

            const position = screenToFlowPosition({
                x: event.clientX,
                y: event.clientY,
            });

            const newNode = {
                id: getId(),
                type,
                position,
                data: { label: `${type} node`, ...data }, // Allow data properties (like label) to override defaults
            };

            setNodes((nds) => nds.concat(newNode));
        },
        [screenToFlowPosition, setNodes],
    );

    const onNodeClick = useCallback((event: React.MouseEvent, node: any) => {
        onNodeSelect(node);
    }, [onNodeSelect]);

    const onNodeDoubleClickInternal = useCallback((event: React.MouseEvent, node: any) => {
        if (onNodeDoubleClick) onNodeDoubleClick(node);
    }, [onNodeDoubleClick]);

    const onPaneClick = useCallback((item: any) => {
       onNodeSelect(null);
    }, [onNodeSelect]);


    return (
        <div className="w-full h-full" ref={reactFlowWrapper}>
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onDrop={onDrop}
                onDragOver={onDragOver}
                onNodeClick={onNodeClick}
                onNodeDoubleClick={onNodeDoubleClickInternal}
                onPaneClick={onPaneClick}
                nodeTypes={nodeTypes}
                fitView
                colorMode="dark"
                defaultEdgeOptions={{ 
                    type: 'smoothstep',
                    style: { strokeWidth: 2, stroke: '#94a3b8' }, // Slate-400
                    markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8' },
                    animated: false
                }}
                deleteKeyCode={['Backspace', 'Delete']}
            >
                <Controls />
                <MiniMap style={{backgroundColor: '#1e293b'}} nodeColor={'#64748b'} />
                <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
            </ReactFlow>
        </div>
    );
}
