import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
    // Return configuration strictly from environment variables.
    // We enforce "Env Only" mode - no database, no file writing via UI.
    return NextResponse.json({
        AGENT_DEFAULT_MODEL: process.env.AGENT_DEFAULT_MODEL || "claude-3-5-sonnet", // Z.ai/Claude default
        AGENT_DEFAULT_TEMPLATE: process.env.AGENT_DEFAULT_TEMPLATE || "",
        AGENT_DEFAULT_CONTEXT: process.env.AGENT_DEFAULT_CONTEXT || "",
        AGENT_DEFAULT_SKILLS: process.env.AGENT_DEFAULT_SKILLS || "",
        
        // Status checks
        IS_AZURE_CONFIGURED: !!(process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_API_KEY), 
        IS_ANTHROPIC_CONFIGURED: !!(process.env.ANTHROPIC_AUTH_TOKEN || process.env.OPENAI_API_KEY)
    });
}

export async function POST(req: Request) {
    return NextResponse.json({ 
        message: "Configuration is managed via .env.local only." 
    }, { status: 403 });
}
