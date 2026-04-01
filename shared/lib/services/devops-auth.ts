import { auth } from "@/auth";
import { AzureDevOpsService } from "./azure-devops-service";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { NextResponse } from "next/server";

interface AuthResult {
    service: AzureDevOpsService;
    session: { accessToken: string };
}

/**
 * Checks tile access, authenticates the request, and returns an AzureDevOpsService instance.
 * Returns a NextResponse with 401/403/500 on failure.
 */
export async function getAuthenticatedDevOpsService(): Promise<AuthResult | NextResponse> {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;

    const session = await auth();
    if (!session?.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const org = process.env.AZURE_DEVOPS_ORG;
    if (!org) {
        return NextResponse.json(
            { error: "Azure DevOps organization not configured" },
            { status: 500 }
        );
    }

    return {
        service: new AzureDevOpsService(session.accessToken, org),
        session: { accessToken: session.accessToken },
    };
}

export function isErrorResponse(result: AuthResult | NextResponse): result is NextResponse {
    return result instanceof NextResponse;
}
