import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
    getFeatures,
    getFeaturesByWorkPackage,
    addFeature,
    updateFeature,
    deleteFeature,
} from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const projectId = req.nextUrl.searchParams.get("projectId");
    const workPackageId = req.nextUrl.searchParams.get("workPackageId");

    if (workPackageId) {
        const features = await getFeaturesByWorkPackage(parseInt(workPackageId));
        return NextResponse.json(features);
    }

    const features = await getFeatures(projectId ? parseInt(projectId) : undefined);
    return NextResponse.json(features);
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { project_id, work_package_id, name, description, budget_hours, deadline, devops_work_item_id, devops_project } = await req.json();
    if (!project_id || !work_package_id || !name) {
        return NextResponse.json({ error: "project_id, work_package_id, name required" }, { status: 400 });
    }

    const feature = await addFeature(session.user.email, project_id, work_package_id, name, description, budget_hours, deadline, devops_work_item_id, devops_project);
    return NextResponse.json(feature, { status: 201 });
}

export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, name, description, budget_hours, deadline, devops_work_item_id, devops_project, status } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await updateFeature(id, name, description, budget_hours, deadline, devops_work_item_id, devops_project, status);
    return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await deleteFeature(id);
    return NextResponse.json({ ok: true });
}
