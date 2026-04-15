import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";

export const runtime = "nodejs";

/**
 * GET /api/dev-board/projects
 * Lists all Azure DevOps projects accessible to the current user.
 * Uses dev-board tile access (not devops tile).
 */
export async function GET() {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.accessToken) {
        return NextResponse.json({ error: "Unauthorized — kein DevOps-Token. Bitte mit Microsoft Entra ID anmelden." }, { status: 401 });
    }

    const org = process.env.AZURE_DEVOPS_ORG;
    if (!org) {
        return NextResponse.json({ error: "AZURE_DEVOPS_ORG nicht konfiguriert" }, { status: 500 });
    }

    try {
        const service = new AzureDevOpsService(session.accessToken, org);
        const projects = await service.getProjects();
        return NextResponse.json(projects);
    } catch (error) {
        console.error("[dev-board/projects] Failed to fetch:", error);
        return NextResponse.json(
            { error: "Projekte konnten nicht geladen werden. Bitte mit Microsoft Entra ID anmelden." },
            { status: 500 }
        );
    }
}
