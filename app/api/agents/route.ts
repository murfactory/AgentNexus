import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    try {
        const { message, agentId, context } = await req.json();

        // TODO: Replace with the User's provided N8N URL
        // Currently using a placeholder or environment variable
        const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL;

        if (!N8N_WEBHOOK_URL) {
            return NextResponse.json({ 
                response: "⚠️ n8n URL not configured. Please add N8N_WEBHOOK_URL to .env.local" 
            });
        }

        // Prepare headers (add auth if configured)
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
        };
        
        if (process.env.N8N_AUTH_TOKEN) {
            headers["x-n8n-auth"] = process.env.N8N_AUTH_TOKEN;
        }

        // Forward request to n8n
        const n8nResponse = await fetch(N8N_WEBHOOK_URL, {
            method: "POST",
            headers: headers,
            body: JSON.stringify({
                chatInput: message,
                agent: agentId,  // 'orchestrator', 'git', 'doc', etc.
                userId: "user-1", 
                sessionId: "session-user-1", // Fixed session for now, or use context.sessionId
                ...context 
            }),
        });

        if (!n8nResponse.ok) {
            throw new Error(`n8n responded with ${n8nResponse.status}`);
        }

        let reply = "";
        const rawText = await n8nResponse.text();

        try {
            if (!rawText || !rawText.trim()) {
                reply = "⚠️ Leere Antwort von n8n. Workflow lief durch, hat aber nichts zurückgegeben.";
            } else {
                const data = JSON.parse(rawText);
                // Handle different JSON structures n8n might return
                reply = data.output || data.text || data.message || (typeof data === 'string' ? data : JSON.stringify(data));
            }
        } catch (e) {
            // If JSON parsing fails, use the raw text (it was probably plain text)
            reply = rawText;
        }

        return NextResponse.json({ response: reply });

    } catch (error: any) {
        console.error("n8n Proxy Error:", error);
        return NextResponse.json({ 
            response: `Error communicating with Agent: ${error.message}` 
        }, { status: 500 });
    }
}
