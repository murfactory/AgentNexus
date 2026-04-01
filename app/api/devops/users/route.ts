import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET() {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    try {
        const users = await service.getUsers();
        const humanUsers = users.filter((u) => u.origin === "aad" || u.origin === "ad");
        return NextResponse.json(humanUsers);
    } catch (error) {
        console.error("Failed to fetch users:", error);
        return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { projectName, userDescriptors } = await req.json();

    if (!projectName || typeof projectName !== "string") {
        return NextResponse.json({ error: "projectName is required" }, { status: 400 });
    }
    if (!Array.isArray(userDescriptors) || userDescriptors.length === 0) {
        return NextResponse.json({ error: "userDescriptors must be a non-empty array" }, { status: 400 });
    }

    try {
        await service.addUsersToProject(projectName, userDescriptors);
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Failed to add users:", error);
        return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to add users" }, { status: 500 });
    }
}
