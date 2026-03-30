import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getWorkPackages, addWorkPackage, updateWorkPackage, deleteWorkPackage } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const projectId = req.nextUrl.searchParams.get("projectId");
    if (!projectId) return NextResponse.json({ error: "projectId required" }, { status: 400 });

    const packages = await getWorkPackages(parseInt(projectId));
    return NextResponse.json(packages);
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { project_id, name, code, is_billable } = await req.json();
    if (!project_id || !name) return NextResponse.json({ error: "project_id and name required" }, { status: 400 });

    const wp = await addWorkPackage(project_id, name, code, is_billable);
    return NextResponse.json(wp, { status: 201 });
}

export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, name, code, is_billable } = await req.json();
    if (!id || !name) return NextResponse.json({ error: "id and name required" }, { status: 400 });

    await updateWorkPackage(id, name, code, is_billable);
    return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await deleteWorkPackage(id);
    return NextResponse.json({ ok: true });
}
