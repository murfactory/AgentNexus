"use client";

import React, { useEffect, useState } from 'react';
import { PropertiesPanel } from './properties-panel';

export function NodeEditorModal({ node, onClose, onSave }: { node: any, onClose: () => void, onSave: (node: any) => void }) {
    if (!node) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-[#1a1d21] rounded-xl shadow-2xl w-full max-w-2xl border border-[#2d3136] flex flex-col max-h-[90vh]">
                
                {/* Modal Header */}
                <div className="flex items-center justify-between p-4 border-b border-[#2d3136] bg-[#222529] rounded-t-xl">
                    <div className="flex items-center gap-3">
                         <div className="w-8 h-8 rounded bg-blue-900/20 text-blue-400 flex items-center justify-center border border-blue-900/50">
                            {/* Simple icon based on type logic could go here, for now generic */}
                            ⚡
                         </div>
                        <div>
                            <h3 className="font-bold text-slate-100">{node.data?.label || node.type}</h3>
                            <p className="text-xs text-slate-500 uppercase tracking-widest">{node.type}</p>
                        </div>
                    </div>
                    <button 
                        onClick={onClose}
                        className="text-slate-400 hover:text-white transition-colors"
                    >
                        ✕
                    </button>
                </div>

                {/* Modal Body (Scrollable) */}
                <div className="flex-1 overflow-y-auto p-6">
                    <PropertiesPanel selectedNode={node} />
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-[#2d3136] bg-[#222529] rounded-b-xl flex justify-end gap-2">
                    <button 
                        onClick={onClose}
                        className="px-4 py-2 text-sm text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={() => { /* Real save logic matching n8n "Execute Node" or "Save" */ onClose(); }}
                        className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded font-medium transition-colors"
                    >
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}
