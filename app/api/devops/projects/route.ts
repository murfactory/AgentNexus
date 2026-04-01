import { getAuthenticatedDevOpsService, isErrorResponse } from "@/shared/lib/services/devops-auth";
import { NextResponse } from "next/server";

export async function GET() {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    try {
        const projects = await service.getProjects();
        return NextResponse.json(projects);
    } catch (error) {
        console.error("Failed to fetch projects:", error);
        return NextResponse.json({ error: "Failed to fetch projects. Ensure you are logged in with Microsoft Entra ID." }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const result = await getAuthenticatedDevOpsService();
    if (isErrorResponse(result)) return result;
    const { service } = result;

    const { name, description, processId } = await req.json();

    if (!name || typeof name !== "string" || !processId || typeof processId !== "string") {
        return NextResponse.json({ error: "Missing or invalid required fields: name, processId" }, { status: 400 });
    }

    // Validate project name format
    if (!/^[a-zA-Z0-9_\s.\-]+$/.test(name)) {
        return NextResponse.json({ error: "Invalid project name. Only letters, numbers, spaces, underscores, dashes, and dots are allowed." }, { status: 400 });
    }

    try {
        const project = await service.createProject(name, description || "", processId);
        return NextResponse.json(project);
    } catch (error: unknown) {
        console.error("Failed to create project:", error);
        const message = error instanceof Error ? error.message : "Unknown error";
        return NextResponse.json({ error: "Failed to create project", details: message }, { status: 500 });
    }
}
