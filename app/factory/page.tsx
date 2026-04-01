"use client";

import React, { useState } from 'react';
import { WorkspaceList } from '@/features/swarm/components/workspace-list';
import { SetupWizard } from '@/features/swarm/components/setup-wizard';
import { SwarmDashboard } from '@/features/swarm/components/swarm-dashboard';
import { TileGuard } from '@/shared/components/tile-guard';

type SwarmView = 'workspace-list' | 'setup-wizard' | 'dashboard';

export default function SwarmCommandCenter() {
    const [view, setView] = useState<SwarmView>('workspace-list');
    const [activeSwarmId, setActiveSwarmId] = useState<string | null>(null);

    const handleOpenSwarm = (swarmId: string) => {
        setActiveSwarmId(swarmId);
        setView('dashboard');
    };

    const handleNewSwarm = () => {
        setView('setup-wizard');
    };

    const handleLaunch = (swarmId: string) => {
        setActiveSwarmId(swarmId);
        setView('dashboard');
    };

    const handleBack = () => {
        setView('workspace-list');
        setActiveSwarmId(null);
    };

    if (view === 'setup-wizard') {
        return <TileGuard tileKey="factory"><SetupWizard onLaunch={handleLaunch} onBack={handleBack} /></TileGuard>;
    }

    if (view === 'dashboard' && activeSwarmId) {
        return <TileGuard tileKey="factory"><SwarmDashboard swarmId={activeSwarmId} onBack={handleBack} /></TileGuard>;
    }

    return <TileGuard tileKey="factory"><WorkspaceList onSelect={handleOpenSwarm} onNew={handleNewSwarm} /></TileGuard>;
}
