"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { WorkspaceList } from '@/features/swarm/components/workspace-list';
import { SetupWizard } from '@/features/swarm/components/setup-wizard';
import { SwarmDashboardV2 } from '@/features/swarm/components/swarm-dashboard-v2';
import { FlowEditor } from '@/features/swarm/components/flow-editor/flow-editor';
import { RoleList } from '@/features/swarm/components/role-management';
import { SkillList } from '@/features/swarm/components/skill-management';
import { TileGuard } from '@/shared/components/tile-guard';
import type { InputValues } from '@/features/swarm/lib/types-v2';

type SwarmView = 'workspace-list' | 'setup-wizard' | 'flow-editor' | 'dashboard-v2' | 'role-management' | 'skill-management';

function SwarmCommandCenterInner() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const idFromUrl = searchParams.get('id');

    const [view, setView] = useState<SwarmView>(idFromUrl ? 'dashboard-v2' : 'workspace-list');
    const [activeSwarmId, setActiveSwarmId] = useState<string | null>(idFromUrl);
    // V3/M2a: flowPreset always stays null (template-driven launch happens via
    // handlePickTemplate → POST /api/swarm/v2). The state remains for the
    // "Blank Canvas → flow-editor without preset" path.
    const [flowPreset, setFlowPreset] = useState<string | null>(null);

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

    const handlePickTemplate = async (templateId: string, inputValues: InputValues) => {
        // V3/M2b-1: direct-launch — create workspace from the chosen team template
        // and route straight to the dashboard. The drawer renders an <InputForm>
        // when the template defines an input_schema; mission_text becomes the
        // legacy `mission` field for backwards-compat with the engine. The API
        // falls back to "Mission für ${tpl.name}" when mission is empty.
        const mission = inputValues.mission_text ?? '';
        try {
            const res = await fetch('/api/swarm/v2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    template_id: templateId,
                    input_values: inputValues,
                    mission,
                }),
            });
            if (!res.ok) {
                console.error('Failed to launch template', await res.text());
                setView('workspace-list');
                return;
            }
            const data = await res.json();
            if (data?.workspace?.id) {
                handleLaunch(data.workspace.id);
            } else {
                console.error('Launch response missing workspace.id', data);
                setView('workspace-list');
            }
        } catch (err) {
            console.error('Failed to launch template', err);
            setView('workspace-list');
        }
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
                onPickPreset={(templateId, inputValues) => {
                    // V3/M2b-1: TeamLibrary now always passes a UUID string + the
                    // canonical input_values payload from the drawer's <InputForm>.
                    // Guard the legacy `null` case (Free-Form-via-null) by
                    // routing it back to the blank-canvas flow editor.
                    if (templateId === null) {
                        handleNewSwarm();
                        return;
                    }
                    void handlePickTemplate(templateId, inputValues);
                }}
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
