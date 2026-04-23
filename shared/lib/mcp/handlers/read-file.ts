// shared/lib/mcp/handlers/read-file.ts
//
// read_file — return the exact content of a source file, optionally sliced
// by line range. Reads from the chunk index (`customer-<slug>`) where AL
// ingestion stores a `full_file` chunk with `content_raw`.
//
// If no `full_file` chunk exists (rare — non-AL files chunked differently),
// we fall back to concatenating all chunks by line order, same pattern as
// get_source.

import type { McpContext } from "../auth/context";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { withAudit } from "../audit-wrapper";
import { requireCustomerIndices, escapeOData } from "./_code-helpers";

export interface ReadFileResult {
    file_path: string;
    found: boolean;
    content: string;
    line_count: number;
    line_start: number;
    line_end: number;
    truncated: boolean;
}

/** Hard cap per response to keep tool outputs within LLM context budgets. */
const MAX_BYTES = 100_000;

export async function readFileHandler(
    ctx: McpContext,
    args: {
        slug: string;
        path: string;
        lineStart?: number;
        lineEnd?: number;
    },
): Promise<ReadFileResult> {
    return withAudit(
        ctx,
        "read_file",
        { slug: args.slug, query: args.path },
        async () => {
            const cctx = await requireCustomerIndices(ctx, args.slug);
            const client = indexManager.getClient(cctx.chunkIndex);
            const escaped = escapeOData(args.path);

            // Prefer the full_file chunk (single source of truth). Fall back to
            // concatenated partial chunks if absent.
            let rawContent = "";
            try {
                const full = await client.search("*", {
                    filter: `metadata_source eq '${escaped}' and metadata_type eq 'full_file'`,
                    top: 1,
                    select: ["content_raw", "content"],
                } as any);
                for await (const hit of full.results) {
                    const d: any = hit.document;
                    rawContent = d.content_raw || d.content || "";
                    break;
                }
            } catch (e: any) {
                if (e?.statusCode !== 404) throw e;
            }

            if (!rawContent) {
                rawContent = await assembleFromChunks(cctx.chunkIndex, escaped);
            }

            if (!rawContent) {
                return {
                    file_path: args.path,
                    found: false,
                    content: "",
                    line_count: 0,
                    line_start: 0,
                    line_end: 0,
                    truncated: false,
                };
            }

            const allLines = rawContent.split("\n");
            const totalLines = allLines.length;

            const start = args.lineStart ? Math.max(1, args.lineStart) : 1;
            const end = args.lineEnd
                ? Math.min(totalLines, args.lineEnd)
                : totalLines;

            const sliced = allLines.slice(start - 1, end).join("\n");
            const truncated = sliced.length > MAX_BYTES;
            // When truncating, back off to the last newline before MAX_BYTES so
            // the LLM doesn't see a half-line at the tail. Fall back to a hard
            // byte cut if no newline fits (pathologically long single line).
            let content = sliced;
            let reportedEnd = end;
            if (truncated) {
                const hardCut = sliced.slice(0, MAX_BYTES);
                const lastNl = hardCut.lastIndexOf("\n");
                content = lastNl > 0 ? hardCut.slice(0, lastNl) : hardCut;
                // Adjust reported line_end to match what was actually returned.
                const returnedLines = content.split("\n").length;
                reportedEnd = start + returnedLines - 1;
            }

            return {
                file_path: args.path,
                found: true,
                content,
                line_count: totalLines,
                line_start: start,
                line_end: reportedEnd,
                truncated,
            };
        },
        (r) => (r.found ? 1 : 0),
    );
}

async function assembleFromChunks(chunkIndex: string, escapedPath: string): Promise<string> {
    const client = indexManager.getClient(chunkIndex);
    try {
        const r = await client.search("*", {
            // Exclude generated chunk types that would pollute the raw file
            // content — semantic_summary (AI overview), dependency_graph
            // (app.json overview) etc. are not part of the source text.
            filter: `metadata_source eq '${escapedPath}' and metadata_type ne 'semantic_summary' and metadata_type ne 'dependency_graph'`,
            top: 1000,
            orderBy: ["metadata_line_start asc"],
            select: ["content_raw", "content"],
        } as any);
        const parts: string[] = [];
        for await (const hit of r.results) {
            const d: any = hit.document;
            const t = d.content_raw || d.content || "";
            if (t) parts.push(t);
        }
        return parts.join("\n");
    } catch {
        return "";
    }
}
