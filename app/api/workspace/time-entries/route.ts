import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
    getTimeEntriesForWeek,
    getTimeEntriesForMonth,
    startTimeEntry,
    stopTimeEntry,
    addManualTimeEntry,
    updateTimeEntry,
    deleteTimeEntry,
} from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const view = req.nextUrl.searchParams.get("view") || "week";
        const offset = parseInt(req.nextUrl.searchParams.get("offset") || "0");

        let entries;
        if (view === "month") {
            entries = await getTimeEntriesForMonth(session.user.email, offset);
        } else {
            entries = await getTimeEntriesForWeek(session.user.email, offset);
        }

        return NextResponse.json(entries);
    } catch (err: any) {
        console.error("[API /time-entries GET]", err.message);
        const status = err.message?.includes("configuration missing") ? 503 : 500;
        return NextResponse.json({ error: "Failed to load time entries", detail: err.message }, { status });
    }
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const body = await req.json();
        const { action } = body;

        if (action === "start") {
            const { description, workPackageId, ons, internalNote, hauptleistung, featureId } = body;
            const entry = await startTimeEntry(session.user.email, description || "", workPackageId, ons, internalNote, hauptleistung, featureId);
            return NextResponse.json(entry, { status: 201 });
        }

        if (action === "stop") {
            const { id, description, ons, internalNote, hauptleistung } = body;
            if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });
            const result = await stopTimeEntry(id, session.user.email, description, ons, internalNote, hauptleistung);
            if (!result) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
            return NextResponse.json(result);
        }

        if (action === "manual") {
            const { description, workPackageId, startTime, durationMinutes, ons, internalNote, hauptleistung, featureId } = body;
            if (!workPackageId || !startTime || !durationMinutes) {
                return NextResponse.json({ error: "workPackageId, startTime, durationMinutes required" }, { status: 400 });
            }
            const entry = await addManualTimeEntry(
                session.user.email, description || "", workPackageId, startTime, durationMinutes, ons, internalNote, hauptleistung, featureId
            );
            return NextResponse.json(entry, { status: 201 });
        }

        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    } catch (err: any) {
        console.error("[API /time-entries POST]", err.message);
        return NextResponse.json({ error: "Failed to process time entry", detail: err.message }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id, description, ons, internalNote, hauptleistung } = await req.json();
        if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

        await updateTimeEntry(id, session.user.email, description, ons, internalNote, hauptleistung);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /time-entries PATCH]", err.message);
        return NextResponse.json({ error: "Failed to update time entry", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

        await deleteTimeEntry(id, session.user.email);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /time-entries DELETE]", err.message);
        return NextResponse.json({ error: "Failed to delete time entry", detail: err.message }, { status: 500 });
    }
}
