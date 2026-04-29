"use client";

import { useState, useEffect } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Loader2, Save, ShieldAlert, Users, Sparkles, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { SettingInput } from "@/features/settings/components/setting-input";
import { SettingSelect } from "@/features/settings/components/setting-select";
import { SettingTextAreaWithFile } from "@/features/settings/components/setting-textarea-with-file";
import { AVAILABLE_MODELS } from "@/shared/config/models";
import { usePageTitle } from "@/shared/components/page-title";

export function SettingsDashboard() {
    usePageTitle("System Configuration");
    const [settings, setSettings] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
    const [accessDenied, setAccessDenied] = useState(false);

    useEffect(() => {
        fetch("/api/settings")
            .then(res => {
                if (res.status === 401 || res.status === 403) {
                    setAccessDenied(true);
                    setLoading(false);
                    return null;
                }
                return res.json();
            })
            .then(data => {
                if (data) {
                    setSettings(data);
                    setLoading(false);
                }
            })
            .catch(err => {
                console.error(err);
                setLoading(false);
            });
    }, []);

    const handleChange = (key: string, value: string) => {
        setSettings(prev => ({ ...prev, [key]: value }));
    };

    const toggleSecret = (key: string) => {
        setShowSecrets(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await fetch("/api/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(settings)
            });
            if (!res.ok) throw new Error("Failed to save");
            alert("Settings saved! Note: You may need to restart the server for changes to take effect.");
        } catch (e) {
            alert("Error saving settings.");
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="flex h-[calc(100vh-3.5rem-2.5rem)] items-center justify-center text-white"><Loader2 className="animate-spin w-8 h-8" /></div>;

    if (accessDenied) return (
        <div className="flex flex-col h-[calc(100vh-3.5rem-2.5rem)] items-center justify-center text-white gap-4">
            <ShieldAlert className="w-16 h-16 text-red-400" />
            <h1 className="text-2xl font-bold">Zugriff verweigert</h1>
            <p className="text-slate-400 max-w-md text-center">Nur Administratoren können die Systemkonfiguration einsehen und bearbeiten.</p>
        </div>
    );

    return (
        <TooltipProvider>
            <div className="text-slate-100 p-8">
                <div className="space-y-8">

                    {/* Header */}
                    <div className="border-b border-slate-800/50 pb-6">
                        <h1 className="text-3xl font-bold text-white">System Configuration</h1>
                        <p className="text-slate-400 mt-1">Manage API Keys, Endpoints, and Integrations.</p>
                    </div>

                    {/* ADMIN NAV — sibling admin pages that have no other entry point in the UI */}
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Link
                            href="/admin"
                            className="group flex items-center justify-between gap-3 border border-slate-800 bg-slate-900/50 px-4 py-3 transition-colors hover:border-[#009cde]/40 hover:bg-slate-900/80"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <Users className="h-5 w-5 shrink-0 text-[#009cde]" />
                                <div className="min-w-0">
                                    <p className="font-semibold text-white">Benutzerverwaltung</p>
                                    <p className="truncate text-xs text-slate-400">Rollen, Aktivierung, Tile-Rechte pro User.</p>
                                </div>
                            </div>
                            <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-[#009cde]" />
                        </Link>
                        <Link
                            href="/admin/tile-ai-settings"
                            className="group flex items-center justify-between gap-3 border border-slate-800 bg-slate-900/50 px-4 py-3 transition-colors hover:border-[#009cde]/40 hover:bg-slate-900/80"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <Sparkles className="h-5 w-5 shrink-0 text-[#009cde]" />
                                <div className="min-w-0">
                                    <p className="font-semibold text-white">Tile-KI-Einstellungen</p>
                                    <p className="truncate text-xs text-slate-400">Modell, Prompt, Temperature pro Tile.</p>
                                </div>
                            </div>
                            <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-[#009cde]" />
                        </Link>
                    </div>

                {/* MASTER CONFIGURATION CARD */}
                <Card className="bg-slate-900/50 border-slate-800">
                    <CardHeader>
                        <CardTitle className="text-2xl text-cyan-400">App Factory & AI Setup</CardTitle>
                        <CardDescription>
                            Master configuration for the AI Agent, including Intelligence (Azure OpenAI), Knowledge (Search), and Behavior Rules.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-12">

                        {/* 1. AGENT BEHAVIOR */}
                        <div className="space-y-6">
                            <div className="border-b border-slate-800 pb-2 mb-4">
                                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                                    <span className="text-cyan-500">1.</span> Agent Behavior
                                </h3>
                                <p className="text-sm text-slate-400">Default models and instructions for new sessions.</p>
                            </div>

                            <SettingSelect
                                label="Default AI Model"
                                confKey="AGENT_DEFAULT_MODEL"
                                options={AVAILABLE_MODELS}
                                description="The default intelligence engine used for coding."
                                tooltip="Alle Modelle in dieser Liste sind Deployments in solution-nexus-foundry-resource (West Europe, Data Zone EUR)."
                                settings={settings} handleChange={handleChange}
                            />
                            <SettingInput
                                label="Default Template Repo"
                                confKey="AGENT_DEFAULT_TEMPLATE"
                                placeholder="org/repo-template"
                                description="The GitHub template repository used when creating new apps."
                                tooltip="e.g. 'Start-Digital-Solutions/AL-Go-App-Template'"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingTextAreaWithFile
                                label="Default Context Rules"
                                confKey="AGENT_DEFAULT_CONTEXT"
                                placeholder="e.g. 'Always use the check-then-act pattern. Prefix all variables with l...'"
                                description="Global instructions injected into the AI context."
                                tooltip="Upload a markdown file to append large rule sets."
                                settings={settings} handleChange={handleChange}
                            />
                             <SettingTextAreaWithFile
                                label="Default Agent Skills"
                                confKey="AGENT_DEFAULT_SKILLS"
                                placeholder="CI/CD, Testing, Report Layouts"
                                description="Comma-separated list of capabilities or detailed skill instructions."
                                tooltip="Upload file to provide complex skill definitions."
                                settings={settings} handleChange={handleChange}
                            />
                        </div>

                        {/* 2. AZURE OPENAI (INTELLIGENCE) */}
                        <div className="space-y-6">
                            <div className="border-b border-slate-800 pb-2 mb-4">
                                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                                    <span className="text-green-500">2.</span> Azure OpenAI (The Brain)
                                </h3>
                                <p className="text-sm text-slate-400">Connection to LLMs and Embedding models.</p>
                            </div>

                             <SettingInput
                                label="OpenAI Endpoint"
                                confKey="AZURE_OPENAI_ENDPOINT"
                                placeholder="https://<resource>.openai.azure.com"
                                description="Your Azure OpenAI Resource Endpoint."
                                tooltip="Found in Azure AI Studio or Azure Portal > OpenAI Resource > Keys and Endpoint"
                                link="https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="API Key"
                                confKey="AZURE_OPENAI_API_KEY"
                                type="password"
                                description="The access key for the Azure OpenAI resource."
                                tooltip="Found in Azure Portal > OpenAI Resource > Keys and Endpoint"
                                link="https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                             <SettingInput
                                label="Standard Chat Model (Deployment Name)"
                                confKey="AZURE_OPENAI_CHAT_DEPLOYMENT"
                                placeholder="gpt-5.4-1"
                                description="Name of the Foundry deployment used for chat."
                                tooltip="Foundry Studio → Deployments. Bei uns: 'gpt-5.4-1' in solution-nexus-foundry-resource."
                                link="https://oai.azure.com/portal/deployments"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                             <SettingInput
                                label="Embedding Model (Deployment Name)"
                                confKey="AZURE_OPENAI_EMBEDDING_DEPLOYMENT"
                                placeholder="text-embedding-3-large"
                                description="Model for vectorizing text (CRITICAL)."
                                tooltip="MUST match the model used when indexing. Typically 'text-embedding-3-large'."
                                link="https://oai.azure.com/portal/deployments"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingSelect
                                label="Reasoning Effort (o1/o3 Models)"
                                confKey="AZURE_OPENAI_REASONING_EFFORT"
                                options={[
                                    { value: "low", label: "Low (Faster)" },
                                    { value: "medium", label: "Medium (Balanced)" },
                                    { value: "high", label: "High (Deep Thinking)" }
                                ]}
                                description="Controls how hard the model 'thinks' before answering. Only affects reasoning models (e.g. o1-preview, o3-mini)."
                                tooltip="High effort increases latency but improves detailed analysis."
                                settings={settings} handleChange={handleChange}
                            />
                            <SettingInput
                                label="Deep Analysis Model (Optional)"
                                confKey="AZURE_LLM_ANALYSIS_DEPLOYMENT"
                                placeholder="gpt-5.4-1"
                                description="High-intelligence model for code analysis."
                                tooltip="Foundry deployment name, e.g. 'gpt-5.4-1' or a future Sonnet-on-Foundry deployment."
                                link="https://ai.azure.com/resource/overview"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                        </div>

                        {/* 3. AZURE AI SEARCH (KNOWLEDGE) */}
                        <div className="space-y-6">
                            <div className="border-b border-slate-800 pb-2 mb-4">
                                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                                    <span className="text-blue-500">3.</span> Azure AI Search (The Memory)
                                </h3>
                                <p className="text-sm text-slate-400">Vector database for RAG (Retrieval Augmented Generation).</p>
                            </div>

                            <SettingInput
                                label="Search Endpoint"
                                confKey="AZURE_SEARCH_ENDPOINT"
                                placeholder="https://<service-name>.search.windows.net"
                                description="The URL of your Azure AI Search service resource."
                                tooltip="Found in Azure Portal > Search Service > Overview > Url"
                                link="https://portal.azure.com/#browse/Microsoft.Search%2FsearchServices"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="Admin Key"
                                confKey="AZURE_SEARCH_KEY"
                                type="password"
                                description="The Admin Key allowing full access to manage indexes."
                                tooltip="Found in Azure Portal > Search Service > Settings > Keys"
                                link="https://portal.azure.com/#browse/Microsoft.Search%2FsearchServices"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="Index Name"
                                confKey="AZURE_SEARCH_INDEX"
                                placeholder="bc-expert-index"
                                description="The name of the index container."
                                tooltip="Arbitrary name, e.g. 'bc-expert-index'. Created automatically if missing."
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                        </div>

                    </CardContent>
                </Card>

                    {/* GitHub Integration */}
                    <Card className="bg-slate-900/50 border-slate-800">
                        <CardHeader>
                            <CardTitle className="text-white">GitHub / DevOps Integration</CardTitle>
                            <CardDescription>
                                Access to Private Repositories & Enterprise Servers.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <SettingInput
                                label="Personal Access Token (PAT)"
                                confKey="GITHUB_TOKEN"
                                type="password"
                                placeholder="ghp_..."
                                description="Token with 'repo' scope."
                                tooltip="Generate in GitHub > Settings > Developer Settings > Personal access tokens (Classic)"
                                link="https://github.com/settings/tokens"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="Enterprise Base URL (Optional)"
                                confKey="AUTH_GITHUB_ENTERPRISE_URL"
                                placeholder="https://github.company.com"
                                description="Base URL for GitHub Enterprise Server."
                                tooltip="Only needed for on-premise GitHub Enterprise. Leave empty for github.com."
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                        </CardContent>
                    </Card>

                     {/* N8N Automation */}
                     <Card className="bg-slate-900/50 border-slate-800">
                        <CardHeader>
                            <CardTitle className="text-pink-400">Automation (n8n)</CardTitle>
                            <CardDescription>
                                Integration with n8n workflow automation.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <SettingInput
                                label="Webhook URL"
                                confKey="N8N_WEBHOOK_URL"
                                placeholder="https://n8n.example.com/webhook/..."
                                description="Endpoint to trigger workflows."
                                tooltip="Copy from your n8n Workflow 'Webhook' node."
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="Auth Token"
                                confKey="N8N_AUTH_TOKEN"
                                type="password"
                                description="Shared secret token."
                                tooltip="If your n8n webhook requires Header Auth."
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                        </CardContent>
                    </Card>

                    <div className="flex justify-end pt-4 pb-12">
                        <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-500 text-white min-w-[150px] h-12 text-lg">
                            {saving ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Saving...</> : <><Save className="mr-2 h-5 w-5" /> Save Configuration</>}
                        </Button>
                    </div>

                </div>
            </div>
        </TooltipProvider>
    );
}
