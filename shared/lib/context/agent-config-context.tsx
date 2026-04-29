"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';
import { CLIENT_DEFAULT_MODEL } from '@/shared/config/models';

export interface AgentConfig {
    model: string;
    template: string;
    context: string;
    skills: string;
}

interface AgentConfigContextType {
    config: AgentConfig;
    updateConfig: (key: keyof AgentConfig, value: string) => void;
    isLoading: boolean;
    /** True when /admin/tile-ai-settings has pinned the model for this tile.
     *  UI should disable the per-session model picker. */
    modelIsAdminLocked: boolean;
}

const AgentConfigContext = createContext<AgentConfigContextType | undefined>(undefined);

export function AgentConfigProvider({ children }: { children: React.ReactNode }) {
    const [config, setConfig] = useState<AgentConfig>({
        model: CLIENT_DEFAULT_MODEL,
        template: "",
        context: "",
        skills: ""
    });
    const [isLoading, setIsLoading] = useState(true);
    const [modelIsAdminLocked, setModelIsAdminLocked] = useState(false);

    // Initial load from the al-app-factory tile-AI config. Admin-set DB values
    // win; legacy AGENT_DEFAULT_* env-vars are served as backward-compat fallback
    // by /api/tile-ai/[tileKey]/effective. Replaces the previous /api/settings
    // call (which is now admin-only and no longer carries these keys).
    useEffect(() => {
        const loadSettings = async () => {
            try {
                const res = await fetch("/api/tile-ai/al-app-factory/effective");
                if (res.ok) {
                    const data = (await res.json()) as {
                        model: string;
                        modelIsExplicit?: boolean;
                        extras: { template?: string; context?: string; skills?: string };
                    };
                    setConfig({
                        model: data.model || CLIENT_DEFAULT_MODEL,
                        template: data.extras?.template ?? "",
                        context: data.extras?.context ?? "",
                        skills: data.extras?.skills ?? "",
                    });
                    setModelIsAdminLocked(data.modelIsExplicit === true);
                }
            } catch (error) {
                console.error("Failed to load agent settings:", error);
            } finally {
                setIsLoading(false);
            }
        };
        loadSettings();
    }, []);

    const updateConfig = (key: keyof AgentConfig, value: string) => {
        setConfig(prev => ({ ...prev, [key]: value }));
    };

    return (
        <AgentConfigContext.Provider value={{ config, updateConfig, isLoading, modelIsAdminLocked }}>
            {children}
        </AgentConfigContext.Provider>
    );
}

export function useAgentConfig() {
    const context = useContext(AgentConfigContext);
    if (context === undefined) {
        throw new Error("useAgentConfig must be used within an AgentConfigProvider");
    }
    return context;
}
