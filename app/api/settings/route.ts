import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { hasPermission, type Role } from "@/shared/lib/auth/rbac";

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
] as const;

const SAVEABLE_KEYS_SET = new Set<string>(SAVEABLE_KEYS);

// Max value length to prevent abuse (generous for context rules / skills)
const MAX_VALUE_LENGTH = 50_000;

/** Resolve the user's RBAC role from the DB, mapping DB roles to RBAC roles. */
async function resolveRole(email: string): Promise<Role> {
    try {
        const user = await getUserByEmail(email);
        if (!user) return "viewer";
        // DB uses "admin" | "manager" | "employee"; RBAC uses "admin" | "developer" | "viewer"
        if (user.role === "admin") return "admin";
        if (user.role === "manager") return "developer";
        return "viewer";
    } catch {
        return "viewer";
    }
}

async function requireSettingsAccess(action: "read" | "write") {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const role = await resolveRole(session.user.email);
    if (!hasPermission(role, "settings", action)) {
        return NextResponse.json({ error: "Forbidden: Insufficient permissions" }, { status: 403 });
    }
    return null; // access granted
}

export async function GET() {
    const denied = await requireSettingsAccess("read");
    if (denied) return denied;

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
    const denied = await requireSettingsAccess("write");
    if (denied) return denied;

    try {
        const incoming = await req.json() as Record<string, string>;

        // Validate: only accept known keys, reject oversized values
        const incomingKeys = Object.keys(incoming);
        const unknownKeys = incomingKeys.filter(k => !SAVEABLE_KEYS_SET.has(k));
        if (unknownKeys.length > 0) {
            return NextResponse.json(
                { error: `Unknown settings keys: ${unknownKeys.join(", ")}` },
                { status: 400 }
            );
        }
        for (const [key, val] of Object.entries(incoming)) {
            if (typeof val !== "string") {
                return NextResponse.json(
                    { error: `Value for '${key}' must be a string` },
                    { status: 400 }
                );
            }
            if (val.length > MAX_VALUE_LENGTH) {
                return NextResponse.json(
                    { error: `Value for '${key}' exceeds maximum length (${MAX_VALUE_LENGTH} chars)` },
                    { status: 400 }
                );
            }
        }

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
