import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

export const runtime = "nodejs";

// Keys that can be saved from the UI
const SAVEABLE_KEYS = [
    'AGENT_DEFAULT_MODEL',
    'AGENT_DEFAULT_TEMPLATE',
    'AGENT_DEFAULT_CONTEXT',
    'AGENT_DEFAULT_SKILLS',
    'AZURE_OPENAI_ENDPOINT',
    'AZURE_OPENAI_API_KEY',
    'AZURE_OPENAI_CHAT_DEPLOYMENT',
    'AZURE_OPENAI_EMBEDDING_DEPLOYMENT',
    'AZURE_OPENAI_REASONING_EFFORT',
    'AZURE_LLM_ANALYSIS_DEPLOYMENT',
    'AZURE_SEARCH_ENDPOINT',
    'AZURE_SEARCH_KEY',
    'AZURE_SEARCH_INDEX',
    'OPENAI_BASE_URL',
    'OPENAI_API_KEY',
    'GITHUB_TOKEN',
    'AUTH_GITHUB_ENTERPRISE_URL',
    'N8N_WEBHOOK_URL',
    'N8N_AUTH_TOKEN',
];

export async function GET() {
    // Return all relevant env vars for the settings UI
    const result: Record<string, string | boolean> = {};

    for (const key of SAVEABLE_KEYS) {
        result[key] = process.env[key] || "";
    }

    // Status checks
    result.IS_AZURE_CONFIGURED = !!(process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_API_KEY);
    result.IS_ANTHROPIC_CONFIGURED = !!(process.env.ANTHROPIC_AUTH_TOKEN || process.env.OPENAI_API_KEY);
    result.IS_OPENAI_CONFIGURED = !!(process.env.OPENAI_API_KEY);

    return NextResponse.json(result);
}

export async function POST(req: Request) {
    try {
        const incoming = await req.json() as Record<string, string>;

        // Read existing .env.local if it exists
        const envPath = path.join(process.cwd(), '.env.local');
        let existing: Record<string, string> = {};
        try {
            const content = await fs.readFile(envPath, 'utf-8');
            for (const line of content.split('\n')) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const eqIdx = trimmed.indexOf('=');
                if (eqIdx === -1) continue;
                const key = trimmed.slice(0, eqIdx).trim();
                // Value may be quoted
                let val = trimmed.slice(eqIdx + 1).trim();
                if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                    val = val.slice(1, -1);
                }
                existing[key] = val;
            }
        } catch {
            // .env.local doesn't exist yet - that's fine
        }

        // Merge only saveable keys
        for (const key of SAVEABLE_KEYS) {
            if (key in incoming) {
                if (incoming[key]) {
                    existing[key] = incoming[key];
                    // Also update process.env so changes take effect immediately
                    process.env[key] = incoming[key];
                } else {
                    delete existing[key];
                }
            }
        }

        // Write back
        const lines: string[] = [
            '# RSM Solution Nexus - Configuration',
            '# Auto-saved from Settings UI',
            '',
        ];
        for (const [key, val] of Object.entries(existing)) {
            // Quote values that contain spaces or special chars
            const needsQuoting = val.includes(' ') || val.includes('#') || val.includes('\n');
            lines.push(`${key}=${needsQuoting ? `"${val}"` : val}`);
        }

        await fs.writeFile(envPath, lines.join('\n') + '\n', 'utf-8');

        return NextResponse.json({
            success: true,
            message: "Settings saved to .env.local. Restart the server for full effect.",
        });
    } catch (error: any) {
        console.error("Failed to save settings:", error);
        return NextResponse.json({
            error: `Failed to save: ${error?.message}`,
        }, { status: 500 });
    }
}
