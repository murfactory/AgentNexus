"use client";

import React, { useState } from 'react';
import { NODE_REGISTRY, NodeDefinition, NodeInput, COMMON_SETTINGS } from '@/features/factory/lib/node-registry';

export function PropertiesPanel({ 
    selectedNode, 
    onNodeChange,
    activeTab = 'parameters'
}: { 
    selectedNode: any, 
    onNodeChange?: (key: string, value: any) => void,
    activeTab?: 'parameters' | 'settings'
}) {

    if (!selectedNode) {
        return (
            <div className="text-slate-500 text-sm text-center mt-10">
                Select a node to view its properties.
            </div>
        );
    }

    const handleChange = (key: string, value: any) => {
        if (onNodeChange) {
            onNodeChange(key, value);
        }
    };

    const nodeType = selectedNode.data?.actionType || selectedNode.data?.triggerType || selectedNode.type; 
    const definition = NODE_REGISTRY[nodeType];

    // Combine registry inputs with common settings
    const allInputs: NodeInput[] = definition 
        ? [...definition.inputs, ...COMMON_SETTINGS] 
        : [];

    const visibleInputs = allInputs.filter(input => (input.tab || 'parameters') === activeTab);

    const renderInput = (input: NodeInput) => {
        const value = selectedNode.data?.[input.name] ?? input.defaultValue ?? '';
        
        const commonClasses = "w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500 mb-1";

        switch (input.type) {
            case 'boolean':
                return (
                    <div className="flex items-center gap-2 mb-2">
                        <input 
                            type="checkbox" 
                            className="w-4 h-4 rounded border-slate-700 bg-slate-800"
                            checked={!!value}
                            onChange={(e) => handleChange(input.name, e.target.checked)}
                        />
                        <span className="text-xs text-slate-300">{input.description || input.label}</span>
                    </div>
                );
            case 'number':
                return (
                    <input 
                        type="number" 
                        className={commonClasses}
                        value={value}
                        onChange={(e) => handleChange(input.name, e.target.value)}
                    />
                );
            case 'select':
                return (
                    <select 
                        className={commonClasses}
                        value={value}
                        onChange={(e) => handleChange(input.name, e.target.value)}
                    >
                        {input.options?.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                );
            case 'json':
                return (
                    <textarea 
                        className={`${commonClasses} font-mono h-24`}
                        placeholder={input.placeholder}
                        value={typeof value === 'object' ? JSON.stringify(value, null, 2) : value}
                        onChange={(e) => handleChange(input.name, e.target.value)}
                    />
                );
            case 'credential':
                return (
                    <input
                        type="password"
                        className={commonClasses}
                        placeholder={input.placeholder}
                        value={value}
                        autoComplete="off"
                        onChange={(e) => handleChange(input.name, e.target.value)}
                    />
                );
            case 'string':
            default:
                return (
                    <input
                        type="text"
                        className={commonClasses}
                        placeholder={input.placeholder}
                        value={value}
                        onChange={(e) => handleChange(input.name, e.target.value)}
                    />
                );
        }
    };

    return (
        <div className="space-y-4">
            <div className="space-y-4 py-2">
                {activeTab === 'parameters' && (
                    <div>
                        <label className="block text-xs font-medium text-slate-400 mb-1">User Label</label>
                        <input 
                            type="text" 
                            className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
                            value={selectedNode.data?.label || ''}
                            onChange={(e) => handleChange('label', e.target.value)}
                        />
                    </div>
                )}

                {definition ? (
                     <div className="space-y-4">
                        {visibleInputs.map(input => (
                            <div key={input.name}>
                                <label className="block text-xs font-medium text-slate-400 mb-1">
                                    {input.label} {input.required && <span className="text-rose-500">*</span>}
                                </label>
                                {renderInput(input)}
                                {input.description && input.type !== 'boolean' && (
                                    <p className="text-[10px] text-slate-500 mt-1">{input.description}</p>
                                )}
                            </div>
                        ))}
                     </div>
                ) : (
                    /* Fallback for Agents/Logic not in Registry yet */
                    <div className="text-xs text-slate-500 italic">Advanced config not available for this node type yet.</div>
                )}
            </div>
        </div>
    );
}
