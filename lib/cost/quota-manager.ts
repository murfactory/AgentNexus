import fs from 'fs/promises';
import path from 'path';

const USAGE_FILE = path.join(process.cwd(), '.next', 'token_usage.json');
const MAX_DAILY_TOKENS = parseInt(process.env.MAX_DAILY_TOKENS || "100000"); // Default 100k tokens

interface DailyUsage {
    date: string;
    totalTokens: number;
    breakdown: {
        [model: string]: number;
    };
}

export async function getUsage(): Promise<DailyUsage> {
    const today = new Date().toISOString().split('T')[0];
    let data: DailyUsage = { date: today, totalTokens: 0, breakdown: {} };

    try {
        const content = await fs.readFile(USAGE_FILE, 'utf-8');
        const parsed = JSON.parse(content);
        if (parsed.date === today) {
            data = parsed;
        }
    } catch (e) {
        // File doesn't exist or invalid, start fresh
    }
    return data;
}

async function saveUsage(data: DailyUsage) {
    // Ensure data dir exists
    const dir = path.dirname(USAGE_FILE);
    try {
        await fs.access(dir);
    } catch {
        await fs.mkdir(dir, { recursive: true });
    }
    await fs.writeFile(USAGE_FILE, JSON.stringify(data, null, 2));
}

export async function checkQuota(estimatedTokens: number = 0) {
    const usage = await getUsage();
    if (usage.totalTokens + estimatedTokens > MAX_DAILY_TOKENS) {
        throw new Error(`Daily Token Quota Exceeded. Used: ${usage.totalTokens}/${MAX_DAILY_TOKENS}`);
    }
}

export async function trackUsage(model: string, tokens: number) {
    if (tokens <= 0) return;
    
    const usage = await getUsage();
    usage.totalTokens += tokens;
    usage.breakdown[model] = (usage.breakdown[model] || 0) + tokens;
    
    await saveUsage(usage);
    console.log(`[Cost] Tracked ${tokens} tokens for ${model}. Daily Total: ${usage.totalTokens}`);
}
