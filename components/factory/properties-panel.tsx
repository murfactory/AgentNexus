"use client";

import React from 'react';

export function PropertiesPanel({ selectedNode }: { selectedNode: any }) {
    if (!selectedNode) {
        return (
            <div className="text-slate-500 text-sm text-center mt-10">
                Select a node to view its properties.
            </div>
        );
    }

    const renderMsDevOpsConfig = () => (
        <div className="space-y-3 border-t border-slate-800 pt-3">
            <h4 className="text-sm font-bold text-blue-400">Azure DevOps Config</h4>
            <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Action</label>
                 <select className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200">
                    <option value="create_work_item">Create Work Item</option>
                    <option value="query_work_items">Query Work Items</option>
                    <option value="update_work_item">Update Work Item</option>
                 </select>
            </div>
             <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Work Item Type</label>
                 <select className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200">
                    <option value="Bug">Bug</option>
                    <option value="User Story">User Story</option>
                    <option value="Task">Task</option>
                 </select>
            </div>
            <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Title Template</label>
                 <input type="text" className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200" placeholder="Bug: {{trigger.body.error}}" />
            </div>
        </div>
    );

    const renderMsBcConfig = () => (
        <div className="space-y-3 border-t border-slate-800 pt-3">
            <h4 className="text-sm font-bold text-blue-400">Business Central Config</h4>
             <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Action</label>
                 <select className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200">
                    <option value="create_record">Create Record</option>
                    <option value="get_record">Get Record</option>
                    <option value="update_record">Update Record</option>
                 </select>
            </div>
             <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Entity (API)</label>
                 <input type="text" className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200" placeholder="customers" />
            </div>
            <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Data (JSON)</label>
                 <textarea className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 h-24 font-mono" placeholder='{ "displayName": "{{trigger.body.name}}" }' />
            </div>
        </div>
    );

    const renderLogicRouterConfig = () => (
         <div className="space-y-3 border-t border-slate-800 pt-3">
            <h4 className="text-sm font-bold text-rose-400">Logic Config</h4>
             <div>
                 <label className="block text-xs font-medium text-slate-400 mb-1">Condition (JS)</label>
                 <textarea className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 h-24 font-mono" placeholder="trigger.body.amount > 1000" />
            </div>
        </div>
    );

    return (
        <div className="space-y-4">
            <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">ID</label>
                <div className="text-sm font-mono bg-slate-800 p-2 rounded text-slate-300">
                    {selectedNode.id}
                </div>
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Type</label>
                <div className="text-sm font-medium text-slate-200 capitalize">
                    {selectedNode.type}
                </div>
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Label</label>
                <input 
                    type="text" 
                    className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
                    defaultValue={selectedNode.data?.label || ''}
                />
            </div>

            {selectedNode.type === 'agent' && (
                <div>
                     <label className="block text-xs font-medium text-slate-400 mb-1">System Prompt</label>
                     <textarea 
                        className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 h-32 focus:outline-none focus:border-blue-500 font-mono"
                        placeholder="You are an AI assistant..."
                        defaultValue={selectedNode.data?.systemPrompt || ''}
                     />
                </div>
            )}

            {selectedNode.data?.actionType === 'logic_app' && (
                <div className="border border-emerald-500/30 rounded p-3 bg-emerald-900/10">
                    <h4 className="text-sm font-bold text-emerald-400 mb-2 flex items-center gap-2">
                        <span>⚡</span> Logic App Config
                    </h4>
                    <div className="mb-3">
                        <label className="block text-xs font-medium text-slate-400 mb-1">Workflow Trigger Name</label>
                        <input 
                            type="text" 
                            className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                            placeholder="e.g. create_jira_ticket"
                            defaultValue={selectedNode.data?.workflowName || ''}
                        />
                    </div>
                </div>
            )}

            {selectedNode.type === 'ms_devops' && renderMsDevOpsConfig()}
            {selectedNode.type === 'ms_business_central' && renderMsBcConfig()}
            {selectedNode.type === 'logic_router' && renderLogicRouterConfig()}
        </div>
    );
}
