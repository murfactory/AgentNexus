import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";

export async function GET() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ id: user.id, email: user.email, role: user.role });
}
