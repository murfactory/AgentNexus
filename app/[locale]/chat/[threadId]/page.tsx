import { ChatPage } from "@/features/chat/components/chat-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ threadId: string }> }) {
    const { threadId } = await params;
    return <ChatPage activeThreadId={threadId} />;
}
