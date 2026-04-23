"use client";

import React, { useState } from 'react';
import { WorkspaceList } from '@/features/swarm/components/workspace-list';
import { SetupWizard } from '@/features/swarm/components/setup-wizard';
import { SwarmDashboard } from '@/features/swarm/components/swarm-dashboard';
import { SwarmDashboardV2 } from '@/features/swarm/components/swarm-dashboard-v2';
import { FlowEditor, type FlowPresetId } from '@/features/swarm/components/flow-editor/flow-editor';
import { RoleList } from '@/features/swarm/components/role-management';
import { SkillList } from '@/features/swarm/components/skill-management';
import { TileGuard } from '@/shared/components/tile-guard';

type SwarmView = 'workspace-list' | 'setup-wizard' | 'flow-editor' | 'dashboard' | 'dashboard-v2' | 'role-management' | 'skill-management';

export default function SwarmCommandCenter() {
    const [view, setView] = useState<SwarmView>('workspace-list');
    const [activeSwarmId, setActiveSwarmId] = useState<string | null>(null);
    const [flowPreset, setFlowPreset] = useState<FlowPresetId | null>(null);

    const handleOpenSwarm = async (swarmId: string) => {
        // Check if this is a V2 swarm (has flow_graph)
        try {
            const res = await fetch(`/api/swarm/v2/${swarmId}`);
            const data = await res.json();
            if (data?.workspace?.flow_graph) {
                setActiveSwarmId(swarmId);
                setView('dashboard-v2');
                return;
            }
        } catch {
            // Fallback to V1 on any error
        }
        setActiveSwarmId(swarmId);
        setView('dashboard');
    };

    const handleNewSwarm = () => {
        setFlowPreset(null);
        setView('flow-editor');
    };

    const handlePickPreset = (preset: FlowPresetId) => {
        setFlowPreset(preset);
        setView('flow-editor');
    };

    const handleLaunch = (swarmId: string) => {
        setActiveSwarmId(swarmId);
        // Swarms launched from FlowEditor are always V2
        setView('dashboard-v2');
    };

    const handleBack = () => {
        setView('workspace-list');
        setActiveSwarmId(null);
        setFlowPreset(null);
    };

    if (view === 'flow-editor') {
        return <TileGuard tileKey="swarm"><FlowEditor onLaunch={handleLaunch} onBack={handleBack} initialPreset={flowPreset} /></TileGuard>;
    }

    if (view === 'setup-wizard') {
        return <TileGuard tileKey="swarm"><SetupWizard onLaunch={handleLaunch} onBack={handleBack} /></TileGuard>;
    }

    if (view === 'dashboard-v2' && activeSwarmId) {
        return <TileGuard tileKey="swarm"><SwarmDashboardV2 swarmId={activeSwarmId} onBack={handleBack} /></TileGuard>;
    }

    if (view === 'dashboard' && activeSwarmId) {
        return <TileGuard tileKey="swarm"><SwarmDashboard swarmId={activeSwarmId} onBack={handleBack} /></TileGuard>;
    }

    if (view === 'role-management') {
        return <TileGuard tileKey="swarm"><RoleList onBack={handleBack} /></TileGuard>;
    }

    if (view === 'skill-management') {
        return <TileGuard tileKey="swarm"><SkillList onBack={handleBack} /></TileGuard>;
    }

    return (
        <TileGuard tileKey="swarm">
            <WorkspaceList
                onSelect={handleOpenSwarm}
                onNew={handleNewSwarm}
                onPickPreset={handlePickPreset}
                onManageRoles={() => setView('role-management')}
                onManageSkills={() => setView('skill-management')}
            />
        </TileGuard>
    );
}
