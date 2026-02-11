import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getTodos, addTodo, toggleTodo, updateTodo, deleteTodo } from "@/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const includeShared = req.nextUrl.searchParams.get("shared") !== "false";
    const todos = await getTodos(session.user.email, includeShared);
    return NextResponse.json(todos);
}

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { title, dueDate, visibility, projectId } = await req.json();
    if (!title) return NextResponse.json({ error: "Title required" }, { status: 400 });

    const todo = await addTodo(session.user.email, title, dueDate, visibility, projectId);
    return NextResponse.json(todo, { status: 201 });
}

export async function PATCH(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, completed, title, dueDate, visibility } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    if (completed !== undefined) {
        await toggleTodo(id, completed);
    } else if (title !== undefined) {
        await updateTodo(id, title, dueDate, visibility);
    }
    return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    await deleteTodo(id, session.user.email);
    return NextResponse.json({ ok: true });
}
