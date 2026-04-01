import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail, hasAnyAdmin, updateUserRole } from "@/shared/lib/db/workspace-client";

// GET — check if system needs bootstrap (no admin exists)
export async function GET() {
    try {
        const exists = await hasAnyAdmin();
        return NextResponse.json({ hasAdmin: exists });
    } catch {
        return NextResponse.json({ hasAdmin: false });
    }
}

// POST — claim admin role (only works if no admin exists yet)
export async function POST() {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const exists = await hasAnyAdmin();
    if (exists) {
        return NextResponse.json({ error: "Ein Admin existiert bereits. Wende dich an den bestehenden Admin." }, { status: 403 });
    }

    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await updateUserRole(user.id, "admin");
    return NextResponse.json({ success: true, message: "Du bist jetzt Admin." });
}
