"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';
import { AVAILABLE_MODELS } from '@/shared/config/models';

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
}

const AgentConfigContext = createContext<AgentConfigContextType | undefined>(undefined);

export function AgentConfigProvider({ children }: { children: React.ReactNode }) {
    const [config, setConfig] = useState<AgentConfig>({
        model: "claude-3-5-sonnet",
        template: "",
        context: "",
        skills: ""
    });
    const [isLoading, setIsLoading] = useState(true);

    // Initial Load from Master Settings
    useEffect(() => {
        const loadSettings = async () => {
            try {
                const res = await fetch("/api/settings");
                if (res.ok) {
                    const data = await res.json();
                    setConfig({
                        model: data.AGENT_DEFAULT_MODEL || AVAILABLE_MODELS[0].value,
                        template: data.AGENT_DEFAULT_TEMPLATE || "",
                        context: data.AGENT_DEFAULT_CONTEXT || "",
                        skills: data.AGENT_DEFAULT_SKILLS || ""
                    });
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
        <AgentConfigContext.Provider value={{ config, updateConfig, isLoading }}>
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
