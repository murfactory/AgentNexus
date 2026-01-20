import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";

const ENV_PATH = path.join(process.cwd(), ".env.local");

// Helper: Parse .env file
function parseEnv(content: string): Record<string, string> {
    const lines = content.split("\n");
    const env: Record<string, string> = {};
    for (const line of lines) {
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match) {
            env[match[1].trim()] = match[2].trim();
        }
    }
    return env;
}

// Helper: Serialize .env file
function serializeEnv(env: Record<string, string>, originalContent: string): string {
    const lines = originalContent.split("\n");
    const newLines = [];
    const keysProcessed = new Set<string>();

    // Update existing lines
    for (const line of lines) {
        const match = line.match(/^([^=]+)=(.*)$/);
        if (match) {
            const key = match[1].trim();
            if (env[key] !== undefined) {
                newLines.push(`${key}=${env[key]}`);
                keysProcessed.add(key);
            } else {
                newLines.push(line);
            }
        } else {
            newLines.push(line);
        }
    }

    // Add new keys
    for (const [key, value] of Object.entries(env)) {
        if (!keysProcessed.has(key)) {
            newLines.push(`${key}=${value}`);
        }
    }

    return newLines.join("\n");
}

export async function GET() {
    try {
        if (!fs.existsSync(ENV_PATH)) {
            return NextResponse.json({});
        }
        const content = fs.readFileSync(ENV_PATH, "utf-8");
        const env = parseEnv(content);
        return NextResponse.json(env);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        
        let content = "";
        if (fs.existsSync(ENV_PATH)) {
            content = fs.readFileSync(ENV_PATH, "utf-8");
        }

        const newContent = serializeEnv(body, content);
        fs.writeFileSync(ENV_PATH, newContent, "utf-8");

        return NextResponse.json({ message: "Settings saved successfully." });

    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
