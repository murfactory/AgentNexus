"use client";

import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Eye, EyeOff, HelpCircle, ExternalLink } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/shared/components/ui/tooltip";

export function SettingInput({ label, confKey, placeholder, type = "text", description, tooltip, link, settings, handleChange, showSecrets, toggleSecret }: any) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start border-b border-slate-800/50 pb-6 last:border-0">
            <div>
                <div className="flex items-center gap-2 mb-1">
                    <Label className="text-base font-semibold text-slate-200">{label}</Label>
                    {(tooltip || link) && (
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild>
                                <div className="cursor-help text-slate-500 hover:text-slate-300 transition-colors">
                                    <HelpCircle className="w-4 h-4" />
                                </div>
                            </TooltipTrigger>
                            <TooltipContent className="bg-slate-800 border-slate-700 text-slate-200 max-w-sm">
                                <p>{tooltip}</p>
                                {link && (
                                    <Link href={link} target="_blank" className="flex items-center gap-1 text-cyan-400 mt-2 hover:underline">
                                        Go to Portal <ExternalLink className="w-3 h-3" />
                                    </Link>
                                )}
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>
                <p className="text-sm text-slate-400">{description}</p>
                <p className="text-xs font-mono text-slate-500 mt-2 select-all">{confKey}</p>
            </div>
            <div className="relative">
                <Input
                    type={type === "password" && showSecrets[confKey] ? "text" : type}
                    value={settings[confKey] || ""}
                    onChange={e => handleChange(confKey, e.target.value)}
                    placeholder={placeholder}
                    className="bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-600 focus:border-cyan-500"
                />
                 {type === "password" && (
                    <button
                        type="button"
                        onClick={() => toggleSecret(confKey)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
                    >
                        {showSecrets[confKey] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                )}
            </div>
        </div>
    );
}
