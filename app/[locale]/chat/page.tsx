import { ChatPage } from "@/features/chat/components/chat-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function Page() {
    return <ChatPage activeThreadId={null} />;
}
