"use client";

import React from 'react';

export function WorkflowList({ onSelectWorkflow }: { onSelectWorkflow: (id: string) => void }) {
    // Mock data for now
    const workflows = [
        { id: '1', name: 'Major Pain - Support Bot', accessed: '2 min ago', status: 'active', runs: 142 },
        { id: '2', name: 'Git Günther - Code Auditor', accessed: '2 hours ago', status: 'active', runs: 89 },
        { id: '3', name: 'Doku Dieter - Wiki Generator', accessed: '1 day ago', status: 'inactive', runs: 12 },
        { id: '4', name: 'New Invoice Processor', accessed: '5 days ago', status: 'draft', runs: 0 },
    ];

    return (
        <div className="p-8 max-w-7xl mx-auto w-full">
            <div className="flex justify-between items-center mb-8">
                <div>
                    <a href="/" className="text-slate-400 hover:text-white flex items-center gap-2 mb-4 text-sm">
                        ← Back to Main Menu
                    </a>
                    <h1 className="text-3xl font-bold text-white mb-2">My Workflows</h1>
                    <p className="text-slate-400">Manage and orchestrate your autonomous agents.</p>
                </div>
                <button 
                    onClick={() => onSelectWorkflow('new')}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-md font-medium flex items-center gap-2 transition-colors"
                >
                    <span>+</span> Create Workflow
                </button>
            </div>

            <div className="bg-[#1a1d21] rounded-lg border border-[#2d3136] overflow-hidden">
                <table className="w-full text-left">
                    <thead>
                        <tr className="border-b border-slate-800 text-slate-400 text-sm">
                            <th className="p-4 font-medium pl-6">Name</th>
                            <th className="p-4 font-medium">Status</th>
                            <th className="p-4 font-medium">Last Accessed</th>
                            <th className="p-4 font-medium">Executions</th>
                            <th className="p-4 font-medium text-right pr-6">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2d3136]">
                        {workflows.map((wf) => (
                            <tr 
                                key={wf.id} 
                                onClick={() => onSelectWorkflow(wf.id)}
                                className="group hover:bg-[#222529] cursor-pointer transition-colors"
                            >
                                <td className="p-4 pl-6">
                                    <div className="font-semibold text-slate-200 group-hover:text-blue-400 transition-colors">
                                        {wf.name}
                                    </div>
                                    <div className="text-xs text-slate-500">ID: {wf.id}</div>
                                </td>
                                <td className="p-4">
                                    <span className={`px-2 py-1 rounded text-xs font-medium border ${
                                        wf.status === 'active' ? 'bg-green-900/20 text-green-400 border-green-800' :
                                        wf.status === 'inactive' ? 'bg-slate-700/20 text-slate-400 border-slate-700' :
                                        'bg-amber-900/20 text-amber-400 border-amber-800'
                                    }`}>
                                        {wf.status}
                                    </span>
                                </td>
                                <td className="p-4 text-slate-400 text-sm">{wf.accessed}</td>
                                <td className="p-4 text-slate-400 text-sm">{wf.runs}</td>
                                <td className="p-4 text-right pr-6">
                                    <button className="text-slate-500 hover:text-white p-2">•••</button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
