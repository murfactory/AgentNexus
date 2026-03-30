"use client";

import { Label } from "@/shared/components/ui/label";
import { HelpCircle } from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/shared/components/ui/tooltip";

export function SettingSelect({ label, confKey, options, description, tooltip, settings, handleChange }: any) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start border-b border-slate-800/50 pb-6 last:border-0">
            <div>
                <div className="flex items-center gap-2 mb-1">
                    <Label className="text-base font-semibold text-slate-200">{label}</Label>
                    {tooltip && (
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                                <div className="cursor-help text-slate-500 hover:text-slate-300 transition-colors">
                                    <HelpCircle className="w-4 h-4" />
                                </div>
                            </TooltipTrigger>
                            <TooltipContent className="bg-slate-800 border-slate-700 text-slate-200 max-w-sm">
                                <p>{tooltip}</p>
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>
                <p className="text-sm text-slate-400">{description}</p>
                <p className="text-xs font-mono text-slate-500 mt-2 select-all">{confKey}</p>
            </div>
            <div>
                <select
                    value={settings[confKey] || ""}
                    onChange={e => handleChange(confKey, e.target.value)}
                    className="w-full h-10 px-3 rounded-md bg-slate-900 border border-slate-700 text-slate-100 focus:border-cyan-500 focus:outline-none"
                >
                    <option value="">(Default)</option>
                    {options.map((opt: any) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                </select>
            </div>
        </div>
    );
}
