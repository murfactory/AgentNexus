import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getNotes, saveNote, deleteNote } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const includeShared = req.nextUrl.searchParams.get("shared") !== "false";
        const notes = await getNotes(session.user.email, includeShared);
        return NextResponse.json(notes);
    } catch (err: any) {
        console.error("[API /notes GET]", err.message);
        const status = err.message?.includes("configuration missing") ? 503 : 500;
        return NextResponse.json({ error: "Failed to load notes", detail: err.message }, { status });
    }
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id, title, content, visibility } = await req.json();
        const note = await saveNote(session.user.email, id || null, title || "Unbenannt", content || "", visibility);
        return NextResponse.json(note, { status: id ? 200 : 201 });
    } catch (err: any) {
        console.error("[API /notes POST]", err.message);
        return NextResponse.json({ error: "Failed to save note", detail: err.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    try {
        const { id } = await req.json();
        if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });
        await deleteNote(id, session.user.email);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("[API /notes DELETE]", err.message);
        return NextResponse.json({ error: "Failed to delete note", detail: err.message }, { status: 500 });
    }
}
