"use client";

import React, { useState } from 'react';
import { WorkspaceList } from '@/features/swarm/components/workspace-list';
import { SetupWizard } from '@/features/swarm/components/setup-wizard';
import { SwarmDashboardV2 } from '@/features/swarm/components/swarm-dashboard-v2';
import { FlowEditor, type FlowPresetId } from '@/features/swarm/components/flow-editor/flow-editor';
import { RoleList } from '@/features/swarm/components/role-management';
import { SkillList } from '@/features/swarm/components/skill-management';
import { TileGuard } from '@/shared/components/tile-guard';

type SwarmView = 'workspace-list' | 'setup-wizard' | 'flow-editor' | 'dashboard-v2' | 'role-management' | 'skill-management';

export default function SwarmCommandCenter() {
    const [view, setView] = useState<SwarmView>('workspace-list');
    const [activeSwarmId, setActiveSwarmId] = useState<string | null>(null);
    const [flowPreset, setFlowPreset] = useState<FlowPresetId | null>(null);

    const handleOpenSwarm = (swarmId: string) => {
        // V3: alle Swarms laufen über die V2-Dashboard-UI (post-V3-Engine).
        // V1-only-Workspaces aus History rendern read-only über dieselbe Route.
        setActiveSwarmId(swarmId);
        setView('dashboard-v2');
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

    // V3: alle Swarm-Sub-Views auf 2x skalieren — Dashboard-Komponenten waren
    // grundsätzlich zu klein zum Lesen. CSS `zoom` ist layout-aware (anders als
    // transform: scale) und in Chrome/Edge/Safari/Firefox nativ unterstützt.
    // Wirkt nur auf Inhalt unterhalb der globalen TopBar (die liegt im Locale-Layout).
    const scaled = (children: React.ReactNode) => (
        <div style={{ zoom: 2 }} className="origin-top-left">
            {children}
        </div>
    );

    if (view === 'flow-editor') {
        return <TileGuard tileKey="swarm">{scaled(<FlowEditor onLaunch={handleLaunch} onBack={handleBack} initialPreset={flowPreset} />)}</TileGuard>;
    }

    if (view === 'setup-wizard') {
        return <TileGuard tileKey="swarm">{scaled(<SetupWizard onLaunch={handleLaunch} onBack={handleBack} />)}</TileGuard>;
    }

    if (view === 'dashboard-v2' && activeSwarmId) {
        return <TileGuard tileKey="swarm">{scaled(<SwarmDashboardV2 swarmId={activeSwarmId} onBack={handleBack} />)}</TileGuard>;
    }

    if (view === 'role-management') {
        return <TileGuard tileKey="swarm">{scaled(<RoleList onBack={handleBack} />)}</TileGuard>;
    }

    if (view === 'skill-management') {
        return <TileGuard tileKey="swarm">{scaled(<SkillList onBack={handleBack} />)}</TileGuard>;
    }

    return (
        <TileGuard tileKey="swarm">
            {scaled(
                <WorkspaceList
                    onSelect={handleOpenSwarm}
                    onNew={handleNewSwarm}
                    onPickPreset={handlePickPreset}
                    onManageRoles={() => setView('role-management')}
                    onManageSkills={() => setView('skill-management')}
                />,
            )}
        </TileGuard>
    );
}
