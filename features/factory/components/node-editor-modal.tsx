"use client";

import React, { useEffect, useState } from 'react';
import { PropertiesPanel } from './properties-panel';

export function NodeEditorModal({ node, onClose, onUpdate }: { node: any, onClose: () => void, onUpdate: (id: string, data: any) => void }) {
    const [activeTab, setActiveTab] = useState<'parameters' | 'settings' | 'output'>('parameters');
    const [localData, setLocalData] = useState<any>(node?.data || {});
    const [isExecuting, setIsExecuting] = useState(false);
    const [executionOutput, setExecutionOutput] = useState<string | null>(null);

    // Sync input node if it changes (less common for modal, but good practice)
    useEffect(() => {
        if (node?.data) setLocalData(node.data);
    }, [node]);

    const handleDataChange = (key: string, value: any) => {
        const newData = { ...localData, [key]: value };
        setLocalData(newData);
        onUpdate(node.id, newData); // Update instantly or on save? n8n updates instantly usually
    };

    const handleExecute = async () => {
        setIsExecuting(true);
        setExecutionOutput(null);
        setActiveTab('output');
        
        try {
            // Determine actual type (e.g. 'action' type might be 'http_request' in data)
            const typeToSend = localData.actionType || node.type;

            // n8n style: we wrap the single set of localData but allow users to define multiple items
            // If the user has provided a custom 'items' array in localData, we use that.
            // For the MVP, we assume localData has a 'test_items' field or we use a default item.
            const testItems = localData.test_items 
                ? (typeof localData.test_items === 'string' ? JSON.parse(localData.test_items) : localData.test_items)
                : [{}];

            const response = await fetch('/api/factory/execute', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nodeType: typeToSend,
                    data: localData,
                    items: testItems, // Pass multiple items
                    context: {
                        trigger: {
                            body: {
                                id: "guid-1234-5678",
                                name: "Demo Customer",
                                email: "demo@example.com",
                                description: "Created via Factory"
                            }
                        },
                        // We could add previous nodes here if we had access to the graph state
                    }
                })
            });

            const result = await response.json();

            setExecutionOutput(JSON.stringify({ 
                status: response.ok ? 'success' : 'error', 
                statusCode: response.status,
                timestamp: new Date().toISOString(),
                results: result // result is now an array
            }, null, 2));

        } catch (error: any) {
             setExecutionOutput(JSON.stringify({ 
                status: 'error', 
                message: error.message,
                timestamp: new Date().toISOString()
            }, null, 2));
        } finally {
            setIsExecuting(false);
        }
    };

    if (!node) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-[#1a1d21] rounded-xl shadow-2xl w-full max-w-4xl border border-[#2d3136] flex flex-col h-[85vh]">
                
                {/* Modal Header */}
                <div className="flex items-center justify-between p-4 border-b border-[#2d3136] bg-[#222529] rounded-t-xl">
                    <div className="flex items-center gap-4">
                         <div className="w-10 h-10 rounded bg-blue-900/20 text-blue-400 flex items-center justify-center border border-blue-900/50 text-xl">
                            {/* In real app, reuse icon logic */}
                            ⚡
                         </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="font-bold text-slate-100 text-lg">{localData.label || node.type}</h3>
                                <span className="text-[10px] uppercase font-bold text-slate-500 border border-slate-700 px-1.5 rounded">{node.type}</span>
                            </div>
                            <p className="text-xs text-slate-500">Node ID: {node.id}</p>
                        </div>
                    </div>
                    <div className="flex gap-2">
                         <button 
                            onClick={handleExecute}
                            className={`px-4 py-1.5 text-sm rounded font-medium flex items-center gap-2 transition-colors ${
                                isExecuting ? 'bg-slate-700 text-slate-400 cursor-wait' : 'bg-green-600 hover:bg-green-500 text-white'
                            }`}
                            disabled={isExecuting}
                        >
                            {isExecuting ? 'Running...' : '▶ Execute Node'}
                        </button>
                        <button 
                            onClick={onClose}
                            className="text-slate-400 hover:text-white transition-colors px-2"
                        >
                            ✕
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-[#2d3136] bg-[#1a1d21]">
                    <button 
                        onClick={() => setActiveTab('parameters')}
                        className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'parameters' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                    >
                        Parameters
                    </button>
                    <button 
                        onClick={() => setActiveTab('settings')}
                        className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'settings' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                    >
                        Settings
                    </button>
                     <button 
                        onClick={() => setActiveTab('output')}
                        className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'output' ? 'border-green-500 text-green-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                    >
                        Output Data
                    </button>
                </div>

                {/* Modal Body (Scrollable) */}
                <div className="flex-1 overflow-y-auto p-0 bg-[#0f1115]">
                    {activeTab === 'parameters' && (
                        <div className="h-full flex gap-0">
                            {/* Left: Logic / Params */}
                            <div className="w-[55%] overflow-y-auto p-6 border-r border-[#2d3136]">
                                <PropertiesPanel 
                                    activeTab="parameters"
                                    selectedNode={{ ...node, data: localData }} 
                                    onNodeChange={handleDataChange} 
                                />
                            </div>
                            {/* Right: Test Items (Batch) */}
                            <div className="w-[45%] bg-[#1a1d21]/50 p-6 overflow-y-auto">
                                <div className="bg-blue-900/10 border border-blue-900/30 rounded-lg p-4">
                                    <div className="flex items-center justify-between mb-4">
                                        <h4 className="text-xs font-bold text-blue-400 flex items-center gap-2">
                                            <span>🧪</span> Test Input Items (Batch)
                                        </h4>
                                        <div className="text-[10px] text-slate-500 bg-slate-900 px-2 py-0.5 rounded">JSON Array</div>
                                    </div>
                                    
                                    <p className="text-[10px] text-slate-400 mb-4 leading-relaxed">
                                        Simulate processing multiple items. Every object in this array will trigger one execution. Use <code className="text-blue-400 bg-blue-900/40 px-1 rounded">{"{{ $json.field }}"}</code> to reference these below.
                                    </p>

                                    <textarea 
                                        className="w-full bg-[#0f1115] border border-[#2d3136] rounded-md p-3 text-xs font-mono text-slate-300 h-64 focus:outline-none focus:border-blue-500 transition-all font-light"
                                        placeholder='[ { "name": "Item 1" }, { "name": "Item 2" } ]'
                                        value={typeof localData.test_items === 'string' ? localData.test_items : JSON.stringify(localData.test_items || [{}], null, 2)}
                                        onChange={(e) => handleDataChange('test_items', e.target.value)}
                                    />
                                    
                                    <div className="mt-4 p-3 bg-slate-900/50 rounded flex gap-3 items-center">
                                        <div className="text-lg">💡</div>
                                        <div className="text-[10px] text-slate-500">
                                            Tip: Each item in the input array will produce a separate record in the "Output Data" tab.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                    
                    {activeTab === 'settings' && (
                         <div className="p-6 max-w-2xl mx-auto">
                             <PropertiesPanel 
                                activeTab="settings"
                                selectedNode={{ ...node, data: localData }} 
                                onNodeChange={handleDataChange} 
                            />
                        </div>
                    )}

                    {activeTab === 'output' && (
                        <div className="p-0 h-full flex flex-col">
                            {isExecuting ? (
                                <div className="flex h-full items-center justify-center text-slate-500 gap-2">
                                    <div className="w-5 h-5 border-2 border-slate-500 border-t-transparent rounded-full animate-spin" />
                                    Executing...
                                </div>
                            ) : executionOutput ? (
                                <div className="h-full relative">
                                    <div className="absolute top-0 left-0 right-0 bg-slate-800 text-xs text-slate-400 px-4 py-2 border-b border-slate-700 flex justify-between">
                                        <span>JSON Output</span>
                                        <span>200 OK</span>
                                    </div>
                                    <pre className="p-4 pt-12 text-xs font-mono text-green-400 overflow-auto h-full w-full">
                                        {executionOutput}
                                    </pre>
                                </div>
                            ) : (
                                <div className="flex h-full items-center justify-center text-slate-500 flex-col gap-2">
                                    <span>No output data available yet.</span>
                                    <button onClick={handleExecute} className="text-blue-400 hover:underline text-sm">Execute node</button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-[#2d3136] bg-[#222529] rounded-b-xl flex justify-between items-center">
                    <div className="text-xs text-slate-500">
                        Changes are saved automatically.
                    </div>
                    <button 
                        onClick={onClose}
                        className="px-6 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-medium transition-colors"
                    >
                        Back to Canvas
                    </button>
                </div>
            </div>
        </div>
    );
}
