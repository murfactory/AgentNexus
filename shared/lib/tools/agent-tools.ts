import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Agent Tool Registry
 *
 * Real tools that swarm agents can use via the Vercel AI SDK tool-calling loop.
 * Each tool is a `tool()` instance with Zod schema + execute function.
 */

// ═══════════════════════════════════════════════
// 1. WEB SEARCH & RESEARCH
// ═══════════════════════════════════════════════

const webSearchSchema = z.object({
    query: z.string().describe('The search query'),
    count: z.number().optional().default(5).describe('Number of results to return (max 10)'),
});

export const webSearchTool = tool({
    description: 'Search the web for current information. Returns a list of results with titles, URLs, and descriptions. Use this to research topics, find documentation, or verify facts.',
    inputSchema: zodSchema(webSearchSchema),
    execute: async ({ query, count }: z.infer<typeof webSearchSchema>) => {
        const braveKey = process.env.BRAVE_SEARCH_API_KEY;

        if (braveKey) {
            const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(count || 5, 10)}`;
            const res = await fetch(url, {
                headers: { 'X-Subscription-Token': braveKey, 'Accept': 'application/json' },
            });
            if (!res.ok) throw new Error(`Brave Search failed: ${res.status}`);
            const data = await res.json();
            const results = (data.web?.results || []).map((r: any) => ({
                title: r.title,
                url: r.url,
                description: r.description,
            }));
            return JSON.stringify({ results, source: 'brave' });
        }

        // Fallback: Jina Search (free, no API key needed)
        const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
            headers: { 'Accept': 'application/json' },
        });
        if (!res.ok) throw new Error(`Jina Search failed: ${res.status}`);
        const text = await res.text();
        return text.slice(0, 8000);
    },
});

const webReadSchema = z.object({
    url: z.string().url().describe('The URL to read'),
});

export const webReadTool = tool({
    description: 'Read the full content of a specific webpage. Returns clean text/markdown extracted from the page. Use this after web_search to read a specific result in detail.',
    inputSchema: zodSchema(webReadSchema),
    execute: async ({ url }: z.infer<typeof webReadSchema>) => {
        const res = await fetch(`https://r.jina.ai/${url}`, {
            headers: {
                'Accept': 'text/plain',
                'X-Return-Format': 'markdown',
            },
        });
        if (!res.ok) throw new Error(`Failed to read ${url}: ${res.status}`);
        const content = await res.text();
        return content.slice(0, 15000);
    },
});

// ═══════════════════════════════════════════════
// 2. FILE SYSTEM OPERATIONS
// ═══════════════════════════════════════════════

/**
 * Resolve a tool-supplied file path against the configured sandbox root.
 *
 * Without the env-var, behavior is unchanged (path.resolve falls back to
 * process.cwd() — historically the App-Service root). Setting
 * `SWARM_SANDBOX_ROOT=/tmp/swarm-sandbox` on the App Service contains all
 * agent-driven file IO inside that directory and rejects any path that
 * tries to escape via `..`.
 *
 * Returns the absolute on-disk path. Throws `Error('Sandbox path traversal …')`
 * if the resolved path is outside the sandbox.
 */
function resolveAgentPath(input: string): string {
    const sandbox = process.env.SWARM_SANDBOX_ROOT;
    if (!sandbox) return path.resolve(input);

    const sandboxAbs = path.resolve(sandbox);
    const candidate = path.isAbsolute(input)
        ? path.resolve(input)
        : path.resolve(sandboxAbs, input);

    // Defense against `../`-style traversal once the sandbox is configured.
    const rel = path.relative(sandboxAbs, candidate);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(
            `Sandbox path traversal blocked: "${input}" resolves outside SWARM_SANDBOX_ROOT (${sandboxAbs}).`,
        );
    }
    return candidate;
}

const fileReadSchema = z.object({
    filePath: z.string().describe('Absolute or relative path to the file'),
});

export const fileReadTool = tool({
    description: 'Read the content of a file from the local filesystem. Use this to examine existing code, configurations, or documents.',
    inputSchema: zodSchema(fileReadSchema),
    execute: async ({ filePath }: z.infer<typeof fileReadSchema>) => {
        const resolvedPath = resolveAgentPath(filePath);
        const stat = await fs.stat(resolvedPath);
        if (stat.size > 500_000) {
            return `Error: File is too large (${(stat.size / 1024).toFixed(0)} KB). Read a specific section instead.`;
        }
        const content = await fs.readFile(resolvedPath, 'utf-8');
        return content;
    },
});

const fileWriteSchema = z.object({
    filePath: z.string().describe('Absolute or relative path to the file'),
    content: z.string().describe('The content to write'),
});

export const fileWriteTool = tool({
    description: 'Write content to a file on the local filesystem. Creates parent directories if they do not exist. Use this to create new files or overwrite existing ones.',
    inputSchema: zodSchema(fileWriteSchema),
    execute: async ({ filePath, content }: z.infer<typeof fileWriteSchema>) => {
        const resolvedPath = resolveAgentPath(filePath);
        await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
        await fs.writeFile(resolvedPath, content, 'utf-8');
        const stat = await fs.stat(resolvedPath);
        return `File written: ${resolvedPath} (${(stat.size / 1024).toFixed(1)} KB)`;
    },
});

const listFilesSchema = z.object({
    dirPath: z.string().describe('Absolute or relative path to the directory'),
    recursive: z.boolean().optional().default(false).describe('If true, list recursively (max 200 entries)'),
});

export const listFilesTool = tool({
    description: 'List files and directories at a given path. Returns names with type indicators (/ for directories).',
    inputSchema: zodSchema(listFilesSchema),
    execute: async ({ dirPath, recursive }: z.infer<typeof listFilesSchema>) => {
        const resolvedPath = resolveAgentPath(dirPath);
        const entries: string[] = [];

        async function walk(dir: string, prefix: string) {
            const items = await fs.readdir(dir, { withFileTypes: true });
            for (const item of items) {
                if (entries.length >= 200) break;
                if (['node_modules', '.git', '.next', 'dist', '__pycache__'].includes(item.name)) continue;
                const rel = prefix ? `${prefix}/${item.name}` : item.name;
                entries.push(item.isDirectory() ? `${rel}/` : rel);
                if (recursive && item.isDirectory()) {
                    await walk(path.join(dir, item.name), rel);
                }
            }
        }

        await walk(resolvedPath, '');
        return entries.join('\n');
    },
});

const searchFilesSchema = z.object({
    dirPath: z.string().describe('Directory to search in'),
    pattern: z.string().describe('Text or regex pattern to search for'),
    fileGlob: z.string().optional().default('*').describe('File pattern filter, e.g. "*.ts" or "*.al"'),
});

export const searchFilesTool = tool({
    description: 'Search for a text pattern in files within a directory. Returns matching lines with file paths and line numbers. Like grep.',
    inputSchema: zodSchema(searchFilesSchema),
    execute: async ({ dirPath, pattern, fileGlob }: z.infer<typeof searchFilesSchema>) => {
        const resolvedPath = resolveAgentPath(dirPath);
        const regex = new RegExp(pattern, 'gi');
        const results: string[] = [];
        const globExt = fileGlob && fileGlob !== '*'
            ? fileGlob.replace('*.', '.') : null;

        async function walkSearch(dir: string) {
            if (results.length >= 50) return;
            const items = await fs.readdir(dir, { withFileTypes: true });
            for (const item of items) {
                if (results.length >= 50) return;
                if (['node_modules', '.git', '.next', 'dist'].includes(item.name)) continue;
                const fullPath = path.join(dir, item.name);
                if (item.isDirectory()) {
                    await walkSearch(fullPath);
                } else {
                    if (globExt && !item.name.endsWith(globExt)) continue;
                    try {
                        const content = await fs.readFile(fullPath, 'utf-8');
                        const lines = content.split('\n');
                        for (let i = 0; i < lines.length; i++) {
                            if (regex.test(lines[i])) {
                                results.push(`${path.relative(resolvedPath, fullPath)}:${i + 1}: ${lines[i].trim()}`);
                                regex.lastIndex = 0;
                            }
                        }
                    } catch { /* skip binary files */ }
                }
            }
        }

        await walkSearch(resolvedPath);
        return results.length > 0
            ? results.join('\n')
            : `No matches found for "${pattern}" in ${dirPath}`;
    },
});

// ═══════════════════════════════════════════════
// 3. DOCUMENT GENERATION
// ═══════════════════════════════════════════════

const generatePdfSchema = z.object({
    markdown: z.string().describe('The markdown content to convert to PDF'),
    outputPath: z.string().describe('Where to save the PDF file (e.g. "./output/report.pdf")'),
    title: z.string().optional().describe('Document title shown in header'),
    author: z.string().optional().default('RSM Solution Nexus').describe('Author shown in footer'),
});

export const generatePdfTool = tool({
    description: 'Generate a professional PDF document from Markdown content. The markdown will be styled and converted to a well-formatted PDF. Returns the file path of the generated PDF. Use this for creating reports, documentation, proposals, etc.',
    inputSchema: zodSchema(generatePdfSchema),
    execute: async ({ markdown, outputPath, title, author }: z.infer<typeof generatePdfSchema>) => {
        const puppeteer = await import('puppeteer');
        const { marked } = await import('marked');

        const htmlBody = await marked.parse(markdown);

        const styledHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');

    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 11pt;
        line-height: 1.7;
        color: #1a1a2e;
        padding: 60px 50px 80px;
    }

    /* Header with title */
    .doc-header {
        border-bottom: 3px solid #0ea5e9;
        padding-bottom: 20px;
        margin-bottom: 30px;
    }
    .doc-header h1 {
        font-size: 24pt;
        font-weight: 700;
        color: #0f172a;
        margin: 0;
    }
    .doc-header .meta {
        font-size: 9pt;
        color: #64748b;
        margin-top: 8px;
    }

    h1 { font-size: 20pt; font-weight: 700; color: #0f172a; margin: 30px 0 12px; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; }
    h2 { font-size: 16pt; font-weight: 600; color: #1e293b; margin: 25px 0 10px; }
    h3 { font-size: 13pt; font-weight: 600; color: #334155; margin: 20px 0 8px; }
    h4 { font-size: 11pt; font-weight: 600; color: #475569; margin: 15px 0 6px; }

    p { margin: 8px 0; }

    ul, ol { margin: 8px 0 8px 24px; }
    li { margin: 4px 0; }

    code {
        background: #f1f5f9;
        border: 1px solid #e2e8f0;
        border-radius: 4px;
        padding: 1px 5px;
        font-family: 'JetBrains Mono', 'Fira Code', monospace;
        font-size: 9.5pt;
    }

    pre {
        background: #0f172a;
        color: #e2e8f0;
        border-radius: 8px;
        padding: 16px;
        margin: 12px 0;
        overflow-x: auto;
        font-size: 9pt;
        line-height: 1.5;
    }
    pre code { background: none; border: none; padding: 0; color: inherit; }

    table {
        width: 100%;
        border-collapse: collapse;
        margin: 12px 0;
        font-size: 10pt;
    }
    th {
        background: #0f172a;
        color: white;
        font-weight: 600;
        text-align: left;
        padding: 10px 12px;
    }
    td {
        padding: 8px 12px;
        border-bottom: 1px solid #e2e8f0;
    }
    tr:nth-child(even) td { background: #f8fafc; }

    blockquote {
        border-left: 4px solid #0ea5e9;
        background: #f0f9ff;
        padding: 12px 16px;
        margin: 12px 0;
        color: #334155;
        font-style: italic;
    }

    hr { border: none; border-top: 2px solid #e2e8f0; margin: 24px 0; }

    strong { font-weight: 600; }

    .page-break { page-break-before: always; }
</style>
</head>
<body>
    ${title ? `<div class="doc-header"><h1>${title}</h1><div class="meta">${author || 'RSM Solution Nexus'} &middot; ${new Date().toLocaleDateString('de-DE', { year: 'numeric', month: 'long', day: 'numeric' })}</div></div>` : ''}
    ${htmlBody}
</body>
</html>`;

        const resolvedOutput = resolveAgentPath(outputPath);
        await fs.mkdir(path.dirname(resolvedOutput), { recursive: true });

        const browser = await puppeteer.default.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });
        try {
            const page = await browser.newPage();
            await page.setContent(styledHtml, { waitUntil: 'networkidle0' });
            await page.pdf({
                path: resolvedOutput,
                format: 'A4',
                printBackground: true,
                margin: { top: '20mm', right: '15mm', bottom: '25mm', left: '15mm' },
                displayHeaderFooter: true,
                headerTemplate: '<div></div>',
                footerTemplate: `
                    <div style="width:100%;font-size:8px;color:#94a3b8;display:flex;justify-content:space-between;padding:0 40px;">
                        <span>${author || 'RSM Solution Nexus'}</span>
                        <span>Seite <span class="pageNumber"></span> von <span class="totalPages"></span></span>
                    </div>`,
            });
        } finally {
            await browser.close();
        }

        const stat = await fs.stat(resolvedOutput);
        return `PDF generated: ${resolvedOutput} (${(stat.size / 1024).toFixed(1)} KB)`;
    },
});

const generateMarkdownSchema = z.object({
    content: z.string().describe('The markdown content'),
    outputPath: z.string().describe('Where to save the file'),
});

export const generateMarkdownTool = tool({
    description: 'Save a Markdown document to disk and also return the content inline. Use this when you need to create documentation, reports, or notes that don\'t need PDF formatting. The content is returned in the tool result so it appears in the agent\'s output and the operator console.',
    inputSchema: zodSchema(generateMarkdownSchema),
    execute: async ({ content, outputPath }: z.infer<typeof generateMarkdownSchema>) => {
        const resolvedPath = resolveAgentPath(outputPath);
        await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
        await fs.writeFile(resolvedPath, content, 'utf-8');
        // V3: return content inline so it lands in agent.last_output and is visible in UI.
        return JSON.stringify({ saved_to: resolvedPath, bytes: Buffer.byteLength(content, 'utf-8'), content });
    },
});

// ═══════════════════════════════════════════════
// 4. TOOL KITS (pre-configured sets per agent role)
// ═══════════════════════════════════════════════

/**
 * Returns tools appropriate for each agent role.
 */
export function getToolsForRole(role: 'coordinator' | 'builder' | 'scout' | 'reviewer'): ToolSet {
    const baseTools = {
        web_search: webSearchTool,
        web_read: webReadTool,
    };

    switch (role) {
        case 'scout':
            return {
                ...baseTools,
                list_files: listFilesTool,
                read_file: fileReadTool,
                search_files: searchFilesTool,
            };

        case 'builder':
            return {
                ...baseTools,
                read_file: fileReadTool,
                write_file: fileWriteTool,
                list_files: listFilesTool,
                search_files: searchFilesTool,
                generate_pdf: generatePdfTool,
                generate_markdown: generateMarkdownTool,
            };

        case 'reviewer':
            return {
                ...baseTools,
                read_file: fileReadTool,
                list_files: listFilesTool,
                search_files: searchFilesTool,
            };

        case 'coordinator':
            return {
                ...baseTools,
                generate_pdf: generatePdfTool,
                generate_markdown: generateMarkdownTool,
            };

        default:
            return baseTools;
    }
}
