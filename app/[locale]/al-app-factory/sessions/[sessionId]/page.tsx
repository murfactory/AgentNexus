// app/[locale]/al-app-factory/sessions/[sessionId]/page.tsx
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getSession, getMessages } from "@/features/al-app-factory/lib/sessions.server";
import { SessionWorkspace } from "@/features/al-app-factory/components/session-workspace";
import { TileGuard } from "@/shared/components/tile-guard";

export default async function SessionPage({ params }: { params: Promise<{ sessionId: string; locale: string }> }) {
    const { sessionId } = await params;
    const authSession = await auth();
    if (!authSession?.user?.email) redirect("/api/auth/signin");
    const me = await getUserByEmail(authSession.user.email);
    if (!me) redirect("/");

    const row = await getSession(me.id, sessionId);
    if (!row) {
        return (
            <TileGuard tileKey="al-app-factory">
                <div className="flex h-[calc(100vh-3.5rem-2.5rem)] items-center justify-center text-gray-400">
                    Session nicht gefunden oder keine Berechtigung.
                </div>
            </TileGuard>
        );
    }
    const messages = await getMessages(sessionId);
    const isOwner = row.user_id === me.id;

    return (
        <TileGuard tileKey="al-app-factory">
            <SessionWorkspace
                sessionId={sessionId}
                initialSession={JSON.parse(JSON.stringify(row))}
                initialMessages={JSON.parse(JSON.stringify(messages))}
                isOwner={isOwner}
            />
        </TileGuard>
    );
}
