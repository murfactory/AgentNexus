"use client";

import React, { useState } from 'react';
import { WorkspaceList } from '@/components/swarm/workspace-list';
import { SetupWizard } from '@/components/swarm/setup-wizard';
import { SwarmDashboard } from '@/components/swarm/swarm-dashboard';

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
        return <SetupWizard onLaunch={handleLaunch} onBack={handleBack} />;
    }

    if (view === 'dashboard' && activeSwarmId) {
        return <SwarmDashboard swarmId={activeSwarmId} onBack={handleBack} />;
    }

    return <WorkspaceList onSelect={handleOpenSwarm} onNew={handleNewSwarm} />;
}
