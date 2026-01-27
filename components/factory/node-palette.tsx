"use client";

import React from 'react';

export function NodePalette() {
    const onDragStart = (event: React.DragEvent, nodeType: string, data?: any) => {
        event.dataTransfer.setData('application/reactflow', nodeType);
        event.dataTransfer.setData('application/reactflow-data', JSON.stringify(data || {}));
        event.dataTransfer.effectAllowed = 'move';
    };

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Agents</h3>
                <div className="space-y-2">
                    <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-slate-700 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'agent', { label: 'Custom Agent' })}
                        draggable
                    >
                        <span>🤖</span> Agent Node
                    </div>
                     <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-slate-700 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'agent', { label: 'Orchestrator', role: 'orchestrator' })}
                        draggable
                    >
                        <span>🪖</span> Orchestrator
                    </div>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Triggers</h3>
                <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'webhook', label: 'Webhook' })}
                            draggable
                        >
                            <span>⚡</span> Webhook
                        </div>
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'schedule', label: 'Schedule' })}
                            draggable
                        >
                            <span>⏰</span> Schedule
                        </div>
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'ms_outlook_trigger', label: 'New Email' })}
                            draggable
                        >
                            <span>📧</span> Mail
                        </div>
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'devops_workitem_changed', label: 'DevOps Change' })}
                            draggable
                        >
                            <span>🚀</span> DevOps
                        </div>
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'bc_record_changed', label: 'BC Record' })}
                            draggable
                        >
                            <span>💼</span> BC
                        </div>
                         <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'github_push', label: 'Git Push' })}
                            draggable
                        >
                            <span>🐙</span> Git Push
                        </div>
                        <div 
                            className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'trigger', { triggerType: 'ms_teams_trigger', label: 'Teams Msg' })}
                            draggable
                        >
                            <span>🟣</span> Teams Msg
                        </div>
                    </div>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Outputs</h3>
                <div className="space-y-2">
                     <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-slate-700 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'response', { label: 'Return Response' })}
                        draggable
                    >
                        <span>📤</span> Return Response
                    </div>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-semibold text-slate-400 mb-2 uppercase tracking-wider">Actions</h3>
                <div className="space-y-2">
                     <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-slate-700 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'action', { type: 'api', label: 'API Call' })}
                        draggable
                    >
                        <span>🔌</span> API Call
                    </div>
                </div>
            </div>

            <div>
                 <h3 className="text-sm font-semibold text-slate-400 mb-2 mt-4 uppercase tracking-wider">Integrations</h3>
                 <div className="space-y-2">
                    <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-emerald-500/30 hover:border-emerald-500 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'action', { label: 'Logic App Trigger', actionType: 'logic_app' })}
                        draggable
                    >
                        <span>⚡</span> Logic App
                    </div>
                     <div 
                        className="bg-slate-800 hover:bg-slate-700 p-3 rounded cursor-move border border-emerald-500/30 hover:border-emerald-500 flex items-center gap-2"
                        onDragStart={(event) => onDragStart(event, 'action', { label: 'HTTP Request', actionType: 'http' })}
                        draggable
                    >
                        <span>🌐</span> HTTP Request
                    </div>
                </div>
            </div>

            <div>
                 <h3 className="text-sm font-semibold text-slate-400 mb-2 mt-4 uppercase tracking-wider">Microsoft Toolset</h3>
                 <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                        <div 
                            className="bg-blue-900/20 hover:bg-blue-900/40 p-2 rounded cursor-move border border-blue-700/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_business_central', { label: 'BC Record' })}
                            draggable
                        >
                            <span>💼</span> BC
                        </div>
                        <div 
                            className="bg-blue-900/20 hover:bg-blue-900/40 p-2 rounded cursor-move border border-blue-500/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_devops', { label: 'DevOps' })}
                            draggable
                        >
                            <span>🚀</span> DevOps
                        </div>
                        <div 
                            className="bg-slate-800 hover:bg-slate-700 p-2 rounded cursor-move border border-slate-600 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_github', { label: 'GitHub' })}
                            draggable
                        >
                            <span>🐙</span> GitHub
                        </div>
                        <div 
                            className="bg-purple-900/20 hover:bg-purple-900/40 p-2 rounded cursor-move border border-purple-500/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_teams', { label: 'Teams' })}
                            draggable
                        >
                            <span>🟣</span> Teams
                        </div>
                        <div 
                            className="bg-blue-900/20 hover:bg-blue-900/40 p-2 rounded cursor-move border border-blue-400/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_outlook', { label: 'Outlook' })}
                            draggable
                        >
                            <span>📧</span> Outlook
                        </div>
                         <div 
                            className="bg-green-900/20 hover:bg-green-900/40 p-2 rounded cursor-move border border-green-600/50 flex items-center gap-2 text-xs"
                            onDragStart={(event) => onDragStart(event, 'ms_excel', { label: 'Excel' })}
                            draggable
                        >
                            <span>🟩</span> Excel
                        </div>
                    </div>
                </div>
            </div>

            <div>
                 <h3 className="text-sm font-semibold text-slate-400 mb-2 mt-4 uppercase tracking-wider">Logic</h3>
                <div className="space-y-2">
                    <div 
                        className="bg-amber-900/20 hover:bg-amber-900/40 p-2 rounded cursor-move border border-amber-600/50 flex items-center gap-2 text-xs"
                        onDragStart={(event) => onDragStart(event, 'ms_code', { label: 'Code' })}
                        draggable
                    >
                        <span>💻</span> Code
                    </div>
                    <div 
                        className="bg-rose-900/20 hover:bg-rose-900/40 p-2 rounded cursor-move border border-rose-500/50 flex items-center gap-2 text-xs"
                        onDragStart={(event) => onDragStart(event, 'split_in_batches', { label: 'Split Batches' })}
                        draggable
                    >
                        <span>✂️</span> Split In Batches
                    </div>
                     <div 
                        className="bg-indigo-900/20 hover:bg-indigo-900/40 p-2 rounded cursor-move border border-indigo-500/50 flex items-center gap-2 text-xs"
                        onDragStart={(event) => onDragStart(event, 'binary_to_json', { label: 'Binary -> JSON' })}
                        draggable
                    >
                        <span>📄</span> Binary to JSON
                    </div>
                    <div 
                        className="bg-rose-900/20 hover:bg-rose-900/40 p-2 rounded cursor-move border border-rose-500/50 flex items-center gap-2 text-xs"
                        onDragStart={(event) => onDragStart(event, 'logic_router', { label: 'Router' })}
                        draggable
                    >
                        <span>🔀</span> Logic Router
                    </div>
                 </div>
            </div>
        </div>
    );
}
