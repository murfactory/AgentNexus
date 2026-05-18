---
name: mcp-extending
description: Use when adding, modifying, or removing an MCP tool in the RSM Solution Nexus MCP server. Establishes the file conventions, security wrapping, REST mirror, and auto-doc regeneration.
---

# Extending the MCP Server

Use this skill any time you add, modify, or remove an MCP tool in this repo. Goal: a new tool ships in under 30 minutes and never drifts from its docs.

## Where things live

- **Tool definitions:** `shared/lib/mcp/tools/<feature>.ts` — name, description, Zod schema, mutation class, tile.
- **Handlers:** `shared/lib/mcp/handlers/<feature>/<verb>-<noun>.ts` — pure functions `(input, ctx) => result`. NO HTTP context.
- **Registration aggregator:** `shared/lib/mcp/tools/index.ts` — re-exports every feature module into `TOOLS`.
- **REST mirror:** `app/api/public/v1/<feature>/<...>/route.ts` — uses `restToolCall()` from `shared/lib/mcp/rest-helpers.ts`.
- **REST URL map:** `scripts/mcp/generate-docs.ts` — `TOOL_REST_MAP` records the URL+method per tool (consumed by OpenAPI generator).
- **Dispatch pipeline:** `shared/lib/mcp/dispatch.ts` — opt-in → tile gate → rate-limit → Zod validate → handler → audit. All of this is automatic; handlers do not call it directly.

## Add a new tool in 9 steps

1. **Identify the feature tile** this tool belongs to (`workspace`, `devops`, `resource-planner`, `projektplaner`, `diagram-generator`, or `knowledge`). Add new tiles in `shared/lib/auth/tile-access.ts` only after the feature itself has a tile row in the DB.

2. **Create the handler** at `shared/lib/mcp/handlers/<feature>/<verb>-<noun>.ts`. Signature:
   ```typescript
   import type { McpContext } from "@/shared/lib/mcp/auth/context";

   export async function myTool(input: MyInput, ctx: McpContext): Promise<MyOutput> {
     // ... business logic
   }
   ```
   Keep handlers thin: Zod-validate (already done by dispatch), call the feature lib, shape the result.

3. **Define the tool** by appending a `McpToolDef` entry in `shared/lib/mcp/tools/<feature>.ts`:
   ```typescript
   {
     name: "feature_verb_noun",     // snake_case, feature prefix mandatory
     description: "...",            // shown in MCP Inspector and Consumer-Skill
     inputSchema: z.object({ ... }).strict(),
     handler: myTool,
     mutationClass: "read" | "write",  // determines rate-limit bucket
     tile: "<feature-tile-key>",
     destructive: true,             // optional — only for irreversible ops
   }
   ```

4. **Register in index.ts** — `shared/lib/mcp/tools/index.ts` already imports from each feature file; if it's a new feature, add `import { FEATURE_TOOLS } from "./feature"` and spread into `TOOLS`.

5. **Security — ownership/admin checks (write tools):**
   - Call `assertOwnership(ctx, "TableName", rowId)` before mutating any row.
   - For cross-user operations (admin-only), call `requireAdmin(ctx)`.
   - The audit wrapper and opt-in/tile checks are injected automatically by `dispatchTool` — no manual call needed.

6. **Database access patterns (important — do not mix):**
   - `withRlsContext(ctx)` — for RLS-gated tables: `WorkspaceTodos`, `WorkspaceNotes`, `WorkspaceWorkPackages`, `WorkspaceTimeEntries`. These enforce row-level security per user.
   - `getPool()` — for cross-user tables: `Projects`, `ResourceAllocations`, `McpJobs`, `DiagramSessions`. These tables are NOT RLS-gated; handler must perform ownership checks manually.
   - INT vs UUID IDs: `WorkspaceTodos.id` is INT, `Projects.id` is UUID, `ResourceAllocations.id` is UUID, `DiagramSessions.id` is UUID. Verify against migration SQL before writing queries.

7. **Add a REST mirror** under `app/api/public/v1/<feature>/...` using `restToolCall`:
   ```typescript
   import { restToolCall } from "@/shared/lib/mcp/rest-helpers";
   export const runtime = "nodejs";
   export async function GET(req: Request) {
     return restToolCall(req, "feature_verb_noun", { /* extract args from URL/query */ });
   }
   ```
   Pick URL shape following REST conventions (`/resource` for list/create, `/resource/{id}` for get/update/delete).

8. **Update TOOL_REST_MAP** in `scripts/mcp/generate-docs.ts` — add an entry mapping your tool name to the new REST path + HTTP method. Without this, the OpenAPI spec and Consumer-Skill will show `—` for the REST column.

9. **Run `npm run mcp:generate-docs`** — updates `.claude/skills/mcp-nexus/SKILL.md`, `docs/mcp-tools.md`, and `app/api/public/v1/openapi.json/route.ts`. Commit all generated files alongside your handler + tool def.

## Verify before shipping

```bash
npx tsc --noEmit                   # 0 TypeScript errors
npm run mcp:generate-docs          # re-confirm output is clean
# Then test via MCP Inspector or curl:
# tools/list must include your new tool
# smoke-call with valid args → success
# smoke-call with invalid args → validation_failed (422)
```

## M0-M5 Lessons — read before coding

- **Verify schema against migrations** before writing any handler. The plan doc sometimes uses stale column names. Source of truth is `shared/lib/db/migrations/0XX_*.sql`.
- **INT vs UUID IDs vary by feature** — do not assume all PKs are UUIDs.
- **`z.union()` schemas** are not rendered cleanly by `z.toJSONSchema()`. For union input (e.g. `diagram_generator_export_png`), consider a discriminated union or document manually.
- **Handler imports at module level** trigger Azure client initialization. The generate-docs script bypasses this with `--env-file=scripts/mcp/.env.generate-docs` (stub vars). Do not add real secrets to that file.
- **Async tools** (>10s): use `createJob` / `completeJob` / `failJob` from `shared/lib/mcp/jobs/job-store.ts`. Return `{ jobId, status: "pending" }` immediately; consumer polls `mcp_get_job({jobId})`.

## When NOT to add a tool

- **Just to expose an existing UI feature without thinking about who's allowed to call it.** Every write tool needs an ownership story.
- **For one-off scripts.** Use a regular API route or a CLI script instead.
- **Without a use-case sentence.** If you cannot write "as a user I want to X so that Y", the tool scope is not clear yet.

## Security checklist (every new write tool)

- [ ] Zod schema rejects oversized/invalid input (`.max()` on strings, `.strict()` on objects)
- [ ] Ownership or admin check before mutation (`assertOwnership` / `requireAdmin`)
- [ ] `mutationClass: "write"` (so the write rate-limit bucket applies)
- [ ] Audit wrapper inherited automatically via `dispatchTool` — no manual call needed
- [ ] Error paths throw `McpError` with a stable code (`not_found`, `resource_not_owned`, etc.), not raw exceptions
- [ ] REST mirror added and tested with a Bearer token

## Anti-patterns

- **Do not skip the REST mirror.** It is one line via `restToolCall` and gives non-MCP clients (Teams-Bot, future ChatGPT Actions) access.
- **Do not put domain logic in the handler.** Delegate to the existing feature lib (`features/<feature>/lib/...`). The handler is glue: dispatch → call lib → shape result.
- **Do not read `process.env` inside a handler body.** Read at module top or via a config helper.
- **Do not return `Date` objects.** Convert to ISO strings — MCP/JSON cannot carry Date natively.
- **Do not forget to run `mcp:generate-docs`** before committing. The Stop-hook runs it automatically at session end, but running it manually before the commit avoids a separate chore-commit.
