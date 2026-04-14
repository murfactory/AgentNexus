import { Button } from "@/shared/components/ui/button";
import { Edit2 } from "lucide-react";
import { AgentConfigDialog } from "@/features/agents/components/agent-config-dialog";

interface AgentConfig {
    model: string;
    template?: string;
    context?: string;
}

interface DevConfigPanelProps {
    config: AgentConfig;
}

export function DevConfigPanel({ config }: DevConfigPanelProps) {
    return (
        <div className="p-4 bg-slate-950 rounded-xl border border-white/20 space-y-4 animate-in slide-in-from-top-2 shadow-2xl shadow-black/50 relative z-50">
            <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
                <h4 className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">Active Agent Configuration</h4>
                <AgentConfigDialog
                    trigger={
                        <Button size="sm" variant="ghost" className="h-6 text-[10px] text-cyan-400 hover:text-cyan-300 hover:bg-cyan-900/20">
                            <Edit2 className="w-3 h-3 mr-1" /> Edit Global Config
                        </Button>
                    }
                />
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs font-mono text-slate-400">
                <div>
                    <span className="block text-slate-500 mb-1">Model</span>
                    <span className="text-white">{config.model}</span>
                </div>
                <div>
                    <span className="block text-slate-500 mb-1">Template</span>
                    <span className="text-white">{config.template || "(None)"}</span>
                </div>
                <div className="col-span-2">
                    <span className="block text-slate-500 mb-1">Context</span>
                    <div className="truncate text-white bg-slate-900/50 p-1 rounded">{config.context || "(Empty)"}</div>
                </div>
            </div>
        </div>
    );
}
