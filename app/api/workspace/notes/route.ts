import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getNotes, saveNote, deleteNote } from "@/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const includeShared = req.nextUrl.searchParams.get("shared") !== "false";
    const notes = await getNotes(session.user.email, includeShared);
    return NextResponse.json(notes);
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, title, content, visibility } = await req.json();
    const note = await saveNote(session.user.email, id || null, title || "Unbenannt", content || "", visibility);
    return NextResponse.json(note, { status: id ? 200 : 201 });
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await deleteNote(id, session.user.email);
    return NextResponse.json({ ok: true });
}
