// shared/lib/mcp/handlers/ask.ts
import type { McpContext } from "../auth/context";
import { executeChat } from "@/app/api/chat/route";
import { withAudit } from "../audit-wrapper";

export interface AskMessage { role: "user" | "assistant"; content: string; }

export interface AskResponse {
  content: string;
  sources: Array<{ source: string; citation?: string; origin_index: string | null }>;
  thread_id: string;   // echoed back for multi-turn hint; V1 stateless
}

export async function askHandler(
  ctx: McpContext,
  args: { slug: string; messages: AskMessage[]; threadId?: string },
): Promise<AskResponse> {
  return withAudit(ctx, "ask", {
    slug: args.slug,
    query: args.messages[args.messages.length - 1]?.content,
  }, async () => {
    if (ctx.allowedCustomerSlugs !== "*" && !ctx.allowedCustomerSlugs.includes(args.slug)) {
      const err: any = new Error("Kein Zugriff auf diesen Kunden");
      err.code = "denied";
      throw err;
    }
    if (!args.messages || args.messages.length === 0) {
      const err: any = new Error("messages required");
      err.code = "bad_request";
      throw err;
    }

    const result = await executeChat({
      messages: args.messages,
      customerSlug: args.slug,
      userEmail: ctx.userEmail,
    });

    return {
      content: result.content,
      sources: result.sources,
      thread_id: args.threadId ?? crypto.randomUUID(),
    };
  });
}
