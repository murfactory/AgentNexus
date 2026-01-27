"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Settings, Upload, HelpCircle } from "lucide-react";
import { useAgentConfig } from "@/lib/context/agent-config-context";
import { useState } from "react";

export function AgentConfigDialog({ trigger }: { trigger?: React.ReactNode }) {
    const { config, updateConfig } = useAgentConfig();
    const [open, setOpen] = useState(false);

    const handleFileUpload = (key: 'context' | 'skills', e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const content = event.target?.result as string;
            const currentVal = config[key] || "";
            const newVal = currentVal + `\n\n--- [File: ${file.name}] ---\n${content}\n------------------------\n`;
            updateConfig(key, newVal);
        };
        reader.readAsText(file);
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                {trigger || (
                    <Button variant="outline" size="sm" className="border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10">
                        <Settings className="w-4 h-4 mr-2" />
                        Agent Config
                    </Button>
                )}
            </DialogTrigger>
            <DialogContent className="bg-slate-950 border-white/10 text-white max-w-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-cyan-400 flex items-center gap-2">
                        <Settings className="w-5 h-5" />
                        App Factory Configuration
                    </DialogTitle>
                    <DialogDescription>
                        Configure the active AI session. Changes here apply immediately to Chat and Development.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-6 py-4">
                    {/* Model & Template */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label className="text-xs uppercase tracking-wider font-semibold text-slate-400">AI Model</Label>
                            <Select value={config.model} onValueChange={(val) => updateConfig('model', val)}>
                                <SelectTrigger className="bg-slate-900 border-white/10">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-slate-900 border-white/10 text-white">
                                    <SelectItem value="gpt-4o">GPT-4o (Azure)</SelectItem>
                                    <SelectItem value="gpt-5.2-preview">GPT-5.2 Preview (Azure)</SelectItem>
                                    <SelectItem value="claude-3-5-sonnet">Claude 3.5 Sonnet (AWS/Azure)</SelectItem>
                                    <SelectItem value="claude-opus-4.5">Claude Opus 4.5 (Azure)</SelectItem>
                                    <SelectItem value="claude-sonnet-4.5">Claude Sonnet 4.5 (Azure)</SelectItem>
                                    <SelectItem value="glm-4">Z.ai GLM-4</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-xs uppercase tracking-wider font-semibold text-slate-400">GitHub Template</Label>
                            <Input 
                                value={config.template} 
                                onChange={(e) => updateConfig('template', e.target.value)} 
                                placeholder="org/repo-template"
                                className="bg-slate-900 border-white/10"
                            />
                        </div>
                    </div>

                    {/* Context */}
                    <div className="space-y-2">
                        <div className="flex justify-between items-center">
                            <Label className="text-xs uppercase tracking-wider font-semibold text-slate-400">Context & Rules</Label>
                            <Label htmlFor="upload-context" className="cursor-pointer text-[10px] text-cyan-400 flex items-center hover:underline">
                                <Upload className="w-3 h-3 mr-1" /> Append File
                            </Label>
                            <Input id="upload-context" type="file" className="hidden" onChange={(e) => handleFileUpload('context', e)} />
                        </div>
                        <Textarea 
                            value={config.context} 
                            onChange={(e) => updateConfig('context', e.target.value)}
                            placeholder="System instructions..."
                            className="bg-slate-900 border-white/10 font-mono text-xs h-32"
                        />
                    </div>

                    {/* Skills */}
                    <div className="space-y-2">
                        <div className="flex justify-between items-center">
                            <Label className="text-xs uppercase tracking-wider font-semibold text-slate-400">Agent Skills</Label>
                             <Label htmlFor="upload-skills" className="cursor-pointer text-[10px] text-cyan-400 flex items-center hover:underline">
                                <Upload className="w-3 h-3 mr-1" /> Append File
                            </Label>
                             <Input id="upload-skills" type="file" className="hidden" onChange={(e) => handleFileUpload('skills', e)} />
                        </div>
                        <Textarea 
                            value={config.skills} 
                            onChange={(e) => updateConfig('skills', e.target.value)}
                            placeholder="Specific capabilities..."
                            className="bg-slate-900 border-white/10 font-mono text-xs h-32"
                        />
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
