import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { NODE_REGISTRY } from '@/features/factory/lib/node-registry';

export const ActionNode = memo(({ data, type, isConnectable, selected }: any) => {

    // Try to find definition in registry
    // Type could be generic 'action' with specific actionType in data, or specific type
    const registryType = data.actionType || data.triggerType || type;
    const def = NODE_REGISTRY[registryType];

    const getNodeStyle = () => {
        if (def) {
            // Map Tailwind color names to border classes if needed, or assume registry has full class or usable name
            // Registry has "blue-600". We need "border-blue-600" and "shadow-blue-900/20"
            const colorBase = def.color.split('-')[0]; // e.g. blue
            return {
                icon: def.icon,
                color: `border-${def.color}`,
                shadow: `shadow-${colorBase}-900/20`
            };
        }

        switch (type) {
            case 'ms_business_central': return { icon: '💼', color: 'border-blue-600', shadow: 'shadow-blue-900/20' };
            case 'ms_devops': return { icon: '🚀', color: 'border-blue-500', shadow: 'shadow-blue-900/20' };
            case 'ms_github': return { icon: '🐙', color: 'border-slate-500', shadow: 'shadow-slate-900/20' };
            case 'ms_outlook': return { icon: '📧', color: 'border-blue-400', shadow: 'shadow-blue-900/20' };
            case 'ms_teams': return { icon: '🟣', color: 'border-purple-500', shadow: 'shadow-purple-900/20' };
            case 'ms_excel': return { icon: '🟩', color: 'border-green-600', shadow: 'shadow-green-900/20' };
            case 'ms_word': return { icon: '🟦', color: 'border-blue-600', shadow: 'shadow-blue-900/20' };
            case 'trigger': return { icon: '⚡', color: 'border-amber-500', shadow: 'shadow-amber-900/20' }; 
            case 'logic_router': return { icon: '🔀', color: 'border-rose-500', shadow: 'shadow-rose-900/20' };
            case 'response': return { icon: '📤', color: 'border-slate-400', shadow: 'shadow-slate-900/20' };
            default: return { icon: '⚡', color: 'border-emerald-500', shadow: 'shadow-emerald-900/20' };
        }
    };

    const style = getNodeStyle();

    return (
        <div className={`
             group relative min-w-[180px] bg-[#1a1d21] rounded-lg border transition-all duration-200
             ${selected ? 'ring-2 ring-blue-500 border-transparent' : 'border-[#2d3136] hover:border-slate-500'}
             ${style.shadow}
        `}>
            {/* Header / Color Strip */}
            <div className={`h-1.5 w-full rounded-t-lg bg-gradient-to-r from-transparent via-current to-transparent opacity-80 ${style.color.replace('border-', 'text-')}`} />
            
            <div className="p-3 flex items-center gap-3">
                {/* Icon Box */}
                <div className={`
                    w-10 h-10 rounded-lg flex items-center justify-center text-xl bg-[#222529] border border-[#2d3136]
                    ${style.color.replace('border-', 'text-')}
                `}>
                    {style.icon}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-slate-200 truncate leading-snug">
                        {data.label}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">
                        {def?.label || data.actionType || data.triggerType || type}
                    </div>
                </div>

                {/* Status Dot (Fake) */}
                <div className="w-1.5 h-1.5 rounded-full bg-slate-600 group-hover:bg-green-500 transition-colors" />
            </div>

            {/* Connection Handles - Subtle and precise */}
             <Handle
                type="target"
                position={Position.Left}
                isConnectable={isConnectable}
                className="!w-3 !h-3 !-left-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
            />
            <Handle
                type="source"
                position={Position.Right}
                isConnectable={isConnectable}
                className="!w-3 !h-3 !-right-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
            />
            
             {/* Logic Router often needs top/bottom */}
             {(type === 'logic_router' || type === 'trigger' || type === 'ms_code' || type === 'split_in_batches' || type === 'binary_to_json') && (
                 <>
                    <Handle type="source" position={Position.Bottom} className="!w-3 !h-3 !-bottom-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500" />
                    <Handle type="target" position={Position.Top} className="!w-3 !h-3 !-top-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500" />
                 </>
             )}
        </div>
    );
});
