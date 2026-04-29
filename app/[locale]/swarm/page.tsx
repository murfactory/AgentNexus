"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { WorkspaceList } from '@/features/swarm/components/workspace-list';
import { SetupWizard } from '@/features/swarm/components/setup-wizard';
import { SwarmDashboardV2 } from '@/features/swarm/components/swarm-dashboard-v2';
import { FlowEditor, type FlowPresetId } from '@/features/swarm/components/flow-editor/flow-editor';
import { RoleList } from '@/features/swarm/components/role-management';
import { SkillList } from '@/features/swarm/components/skill-management';
import { TileGuard } from '@/shared/components/tile-guard';

type SwarmView = 'workspace-list' | 'setup-wizard' | 'flow-editor' | 'dashboard-v2' | 'role-management' | 'skill-management';

function SwarmCommandCenterInner() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const idFromUrl = searchParams.get('id');

    const [view, setView] = useState<SwarmView>(idFromUrl ? 'dashboard-v2' : 'workspace-list');
    const [activeSwarmId, setActiveSwarmId] = useState<string | null>(idFromUrl);
    const [flowPreset, setFlowPreset] = useState<FlowPresetId | null>(null);

    // Sync URL → state when ?id= changes (z.B. via Bell-Notification-Klick)
    useEffect(() => {
        if (idFromUrl && idFromUrl !== activeSwarmId) {
            setActiveSwarmId(idFromUrl);
            setView('dashboard-v2');
        }
    }, [idFromUrl, activeSwarmId]);

    const handleOpenSwarm = (swarmId: string) => {
        setActiveSwarmId(swarmId);
        setView('dashboard-v2');
        // V3: deep-link in der URL spiegeln, damit Bell-Notifications direkt
        // auf den konkreten Run führen und der User die URL teilen/bookmarken kann.
        router.replace(`${pathname}?id=${swarmId}`);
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
        setView('dashboard-v2');
        router.replace(`${pathname}?id=${swarmId}`);
    };

    const handleBack = () => {
        setView('workspace-list');
        setActiveSwarmId(null);
        setFlowPreset(null);
        // V3: ?id= aus der URL räumen wenn der User zurück zur Liste geht
        router.replace(pathname);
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

export default function SwarmCommandCenter() {
    return (
        <Suspense fallback={null}>
            <SwarmCommandCenterInner />
        </Suspense>
    );
}
