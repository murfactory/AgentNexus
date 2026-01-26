"use client";

import React, { useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { WorkflowCanvas } from '@/components/factory/workflow-canvas';
import { NodePalette } from '@/components/factory/node-palette';
import { WorkflowList } from '@/components/factory/workflow-list';
import { NodeEditorModal } from '@/components/factory/node-editor-modal';

export default function AgentFactoryPage() {
    const [view, setView] = useState<'list' | 'editor'>('list');
    const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
    const [selectedNode, setSelectedNode] = useState<any>(null); // For sidebar single-click
    const [editingNode, setEditingNode] = useState<any>(null);   // For modal double-click

    const handleSelectWorkflow = (id: string) => {
        setSelectedWorkflowId(id);
        setView('editor');
    };

    const handleBackToDashboard = () => {
        setView('list');
        setSelectedWorkflowId(null);
    };

    const onNodeDoubleClick = (node: any) => {
        setEditingNode(node);
    };

    if (view === 'list') {
        return (
            <div className="min-h-screen w-full bg-[#0f1115] text-slate-200">
                 {/* Top Bar for Dashboard */}
                 <div className="h-14 border-b border-[#2d3136] bg-[#1a1d21] flex items-center px-6">
                    <span className="font-bold text-lg bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">
                        AgentNexus Factory
                    </span>
                 </div>
                 <WorkflowList onSelectWorkflow={handleSelectWorkflow} />
            </div>
        );
    }

    return (
        <div className="flex h-screen w-full bg-slate-950 text-slate-200">
            {/* Modal Layer */}
            {editingNode && (
                <NodeEditorModal 
                    node={editingNode} 
                    onClose={() => setEditingNode(null)} 
                    onSave={() => setEditingNode(null)} 
                />
            )}

            {/* Left Sidebar: Node Palette */}
            <div className="w-64 border-r border-[#2d3136] bg-[#1a1d21] p-4 flex flex-col z-10 shadow-xl">
                <div className="mb-6">
                    <button 
                        onClick={handleBackToDashboard}
                        className="text-slate-400 hover:text-white flex items-center gap-2 mb-4 text-xs uppercase tracking-widest font-bold"
                    >
                        ← Back to List
                    </button>
                    <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold truncate">
                            {selectedWorkflowId === 'new' ? 'Untitled Workflow' : 'Major Pain - Bot'}
                        </h2>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-900/40 text-green-400 border border-green-800">
                            Active
                        </span>
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <NodePalette />
                </div>
            </div>

            {/* Main Canvas Area */}
            <div className="flex-1 h-full relative bg-[#0f1115]">
                <ReactFlowProvider>
                    <WorkflowCanvas 
                        onNodeSelect={setSelectedNode} 
                        onNodeDoubleClick={onNodeDoubleClick} // Pass double click handler
                    />
                </ReactFlowProvider>
            </div>
        </div>
    );
}
