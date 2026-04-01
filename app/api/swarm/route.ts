import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import {
    createSwarmWorkspace,
    getSwarmWorkspaces,
    createSwarmAgent,
    deleteSwarmWorkspace,
} from "@/shared/lib/db/swarm-client";
import type { TeamConfig, SwarmSettings, SwarmAgentRole, SwarmExecutionContext } from "@/features/swarm/lib/types";
import { SWARM_ROLES } from "@/features/swarm/lib/types";
import { runSwarm } from "@/features/swarm/lib/swarm-engine";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const workspaces = await getSwarmWorkspaces(session.user.email);
        return NextResponse.json({ workspaces });
    } catch (error: any) {
        console.error("Failed to fetch swarm workspaces:", error?.message);
        return NextResponse.json({ workspaces: [] });
    }
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { name, mission, teamConfig, settings } = await req.json() as {
            name: string;
            mission: string;
            teamConfig: TeamConfig;
            settings?: SwarmSettings;
        };

        if (!name || !mission || !teamConfig) {
            return NextResponse.json({ error: "name, mission, and teamConfig required" }, { status: 400 });
        }

        // Input length validation
        if (name.length > 200) {
            return NextResponse.json({ error: "Name darf maximal 200 Zeichen lang sein." }, { status: 400 });
        }
        if (mission.length > 10000) {
            return NextResponse.json({ error: "Mission darf maximal 10.000 Zeichen lang sein." }, { status: 400 });
        }

        // Validate team config bounds
        const roles = ['coordinator', 'builder', 'scout', 'reviewer'] as const;
        for (const role of roles) {
            const count = teamConfig[role];
            if (typeof count !== 'number' || count < 0 || count > 5) {
                return NextResponse.json({ error: `Ungültige Teamkonfiguration für ${role}` }, { status: 400 });
            }
        }
        if ((teamConfig.coordinator || 0) < 1) {
            return NextResponse.json({ error: "Mindestens 1 Coordinator erforderlich." }, { status: 400 });
        }

        // Create workspace
        const workspace = await createSwarmWorkspace(
            session.user.email,
            name,
            mission,
            teamConfig,
            settings || {}
        );

        // Create agent rows based on team config
        const agentPromises: Promise<any>[] = [];
        for (const [role, count] of Object.entries(teamConfig) as [SwarmAgentRole, number][]) {
            for (let i = 0; i < count; i++) {
                const roleMeta = SWARM_ROLES[role];
                const agentName = count > 1 ? `${roleMeta.label} ${i + 1}` : roleMeta.label;
                agentPromises.push(createSwarmAgent(workspace.id, role, agentName, i));
            }
        }
        const agents = await Promise.all(agentPromises);

        // Fire-and-forget: launch swarm execution in background
        const executionCtx: SwarmExecutionContext = {
            swarmId: workspace.id,
            userId: session.user.email!,
            mission,
            teamConfig,
            settings: settings || {},
            agents,
        };

        runSwarm(executionCtx).catch(err => {
            console.error(`[Swarm ${workspace.id}] Background execution failed:`, err?.message);
        });

        return NextResponse.json({ workspace, agents });
    } catch (error: any) {
        console.error("Failed to create swarm:", error?.message);
        return NextResponse.json({
            error: "Swarm konnte nicht erstellt werden.",
            details: error?.message,
        }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await req.json();
        if (!id) {
            return NextResponse.json({ error: "id required" }, { status: 400 });
        }
        const deleted = await deleteSwarmWorkspace(id, session.user.email);
        return NextResponse.json({ deleted });
    } catch (error: any) {
        console.error("Failed to delete swarm:", error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
