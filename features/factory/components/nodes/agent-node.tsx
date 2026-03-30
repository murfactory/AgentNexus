"use client";

import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

export const AgentNode = memo(({ data, selected }: { data: any, selected: boolean }) => {
  return (
    <div
      className={`
        group relative min-w-[200px] bg-[#1a1d21] rounded-lg border transition-all duration-200
        ${selected ? 'ring-2 ring-blue-500 border-transparent' : 'border-[#2d3136] hover:border-slate-500'}
        shadow-blue-900/10
      `}
    >
        {/* Header Strip */}
        <div className="h-1.5 w-full rounded-t-lg bg-gradient-to-r from-blue-600 to-purple-600 opacity-80" />

      <div className="p-3 flex items-center gap-3">
        {/* Icon Box */}
        <div className="w-10 h-10 rounded-lg flex items-center justify-center text-xl bg-[#222529] border border-[#2d3136] text-blue-400">
          {data.icon || '🤖'}
        </div>
        
        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold text-slate-200 truncate leading-snug">{data.label}</div>
          <div className="text-[10px] text-slate-500 truncate mt-0.5">{data.role || 'Agent'}</div>
        </div>

        {/* Status Dot */}
         <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
      </div>

       {/* Handles - Input Top/Left, Output Bottom/Right */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !-left-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !-right-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
      />
       <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !-top-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !-bottom-1.5 !bg-[#2d3136] !border-2 !border-slate-500 hover:!bg-blue-500 hover:!border-blue-500 transition-colors"
      />
    </div>
  );
});

AgentNode.displayName = 'AgentNode';
