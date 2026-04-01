"use client";

import { useState, useEffect } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Loader2, Save, ArrowLeft, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { SettingInput } from "@/features/settings/components/setting-input";
import { SettingSelect } from "@/features/settings/components/setting-select";
import { SettingTextAreaWithFile } from "@/features/settings/components/setting-textarea-with-file";

export function SettingsDashboard() {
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

    const [backUrl, setBackUrl] = useState("/");

    useEffect(() => {
        // Client-side only: Determine back URL from query param or history
        const params = new URLSearchParams(window.location.search);
        const from = params.get("from");
        if (from) setBackUrl(from);
    }, []);

    if (loading) return <div className="flex h-screen items-center justify-center bg-[#0B1120] text-white"><Loader2 className="animate-spin w-8 h-8" /></div>;

    if (accessDenied) return (
        <div className="flex flex-col h-screen items-center justify-center bg-[#0B1120] text-white gap-4">
            <ShieldAlert className="w-16 h-16 text-red-400" />
            <h1 className="text-2xl font-bold">Zugriff verweigert</h1>
            <p className="text-slate-400 max-w-md text-center">Nur Administratoren können die Systemkonfiguration einsehen und bearbeiten.</p>
            <Link href="/">
                <Button variant="outline" className="mt-4 border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700">
                    <ArrowLeft className="w-4 h-4 mr-2" /> Zurück zum Dashboard
                </Button>
            </Link>
        </div>
    );

    return (
        <TooltipProvider>
            <div className="min-h-screen bg-[#0B1120] text-slate-100 p-8">
                <div className="max-w-4xl mx-auto space-y-8">

                    {/* Header */}
                    <div className="flex items-center gap-6 border-b border-slate-800/50 pb-6">
                         <Link href={backUrl}>
                            <Button variant="outline" size="icon" className="border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700">
                                <ArrowLeft className="w-5 h-5" />
                            </Button>
                        </Link>
                        <div>
                            <h1 className="text-3xl font-bold text-white">System Configuration</h1>
                            <p className="text-slate-400 mt-1">Manage API Keys, Endpoints, and Integrations.</p>
                        </div>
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
                                options={[
                                    { value: "glm-5", label: "GLM-5 (Z.ai - Flagship)" },
                                    { value: "glm-4.7", label: "GLM-4.7 (Z.ai - Standard)" },
                                    { value: "glm-4.5-air", label: "GLM-4.5-air (Z.ai - Fast)" },
                                    { value: "gpt-4o", label: "GPT-4o (Azure)" },
                                    { value: "gpt-5.2-preview", label: "GPT-5.2 Preview (Azure)" },
                                    { value: "claude-3-5-sonnet", label: "Claude 3.5 Sonnet (Z.ai)" },
                                    { value: "claude-opus-4.5", label: "Claude Opus 4.5 (Z.ai)" },
                                    { value: "claude-sonnet-4.5", label: "Claude Sonnet 4.5 (Z.ai)" },
                                ]}
                                description="The default intelligence engine used for coding."
                                tooltip="Some models like GPT-5.2 or Opus 4.5 require specific Azure deployments."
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
                                placeholder="gpt-4o"
                                description="Name of the deployment used for Chat."
                                tooltip="Found in Azure AI Studio > Deployments. Example: 'gpt-4o' or 'gpt-35-turbo'"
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
                                placeholder="gpt-4o"
                                description="High-intelligence model for code analysis."
                                tooltip="Recommended: 'gpt-4o' or 'claude-3-5-sonnet' (if available via MaaS)"
                                link="https://oai.azure.com/portal/deployments"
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

                         {/* 4. EXTERNAL MODELS (Z.AI) */}
                         <div className="space-y-6">
                            <div className="border-b border-slate-800 pb-2 mb-4">
                                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                                    <span className="text-purple-500">4.</span> External Models (Z.ai / GLM)
                                </h3>
                                <p className="text-sm text-slate-400">Configuration for Z.ai or other OpenAI-compatible providers.</p>
                            </div>

                             <SettingInput
                                label="API Base URL"
                                confKey="OPENAI_BASE_URL"
                                placeholder="https://open.bigmodel.cn/api/paas/v4/"
                                description="The Base URL for the OpenAI-compatible provider."
                                tooltip="For Z.ai, usually 'https://open.bigmodel.cn/api/paas/v4/'"
                                link="https://open.bigmodel.cn/dev/api#sdk_install"
                                settings={settings} handleChange={handleChange} showSecrets={showSecrets} toggleSecret={toggleSecret}
                            />
                            <SettingInput
                                label="API Key"
                                confKey="OPENAI_API_KEY"
                                type="password"
                                description="The API Key for the external provider."
                                tooltip="Your Z.ai / ZhipuAI API Key."
                                link="https://open.bigmodel.cn/usercenter/apikeys"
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
