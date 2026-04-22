import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { listSessions, createSession } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const session = await auth();
    const me = await getUserByEmail(session!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const scope = (req.nextUrl.searchParams.get("scope") as "mine" | "team") || "mine";
    if (scope !== "mine" && scope !== "team") {
        return fail("VALIDATION_FAILED", "scope must be 'mine' or 'team'");
    }
    const rows = await listSessions(me.id, scope);
    return ok(rows);
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const session = await auth();
    const me = await getUserByEmail(session!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode;
    if (mode !== "new" && mode !== "extend") {
        return fail("VALIDATION_FAILED", "mode must be 'new' or 'extend'");
    }
    if (mode === "extend" && (!body.target_repo?.owner || !body.target_repo?.repo)) {
        return fail("VALIDATION_FAILED", "extend mode requires target_repo { owner, repo }");
    }
    const id = await createSession(me.id, {
        mode,
        target_repo: body.target_repo,
        base_blueprint: body.base_blueprint,
    });
    return ok({ id });
}
