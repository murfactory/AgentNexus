"use client";

import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { HelpCircle, Upload } from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/shared/components/ui/tooltip";

export function SettingTextAreaWithFile({ label, confKey, placeholder, description, tooltip, settings, handleChange }: any) {
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const content = event.target?.result as string;
            const currentVal = settings[confKey] || "";
            // Append with separator
            const newVal = currentVal + `\n\n--- [File: ${file.name}] ---\n${content}\n------------------------\n`;
            handleChange(confKey, newVal);
        };
        reader.readAsText(file);
    };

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
                <div className="mt-4">
                     <Label htmlFor={`file-${confKey}`} className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors border border-slate-700">
                        <Upload className="w-3 h-3" />
                        Append File Content (MD/Text)
                        <Input
                            id={`file-${confKey}`}
                            type="file"
                            className="hidden"
                            accept=".md,.txt,.json,.al,.xml"
                            onChange={handleFileUpload}
                        />
                    </Label>
                </div>
            </div>
            <div>
                 <textarea
                    value={settings[confKey] || ""}
                    onChange={e => handleChange(confKey, e.target.value)}
                    placeholder={placeholder}
                    className="w-full h-64 px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-slate-100 focus:border-cyan-500 focus:outline-none font-mono text-xs scrollbar-thin scrollbar-thumb-slate-700"
                />
            </div>
        </div>
    );
}
