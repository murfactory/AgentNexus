// shared/lib/mcp/tools/knowledge.ts
//
// All Knowledge-Base tool definitions (V1 + code-intelligence tools).
// These are the exact same 10 tools previously in tool-descriptions.ts,
// now wrapped in McpToolDef shape with handler references and metadata.
//
// inputSchema fields have been converted from JSON-schema literals to Zod
// schemas. Behaviour is unchanged — descriptions, handler logic, and allowed
// input shapes are identical. zodToJsonSchema is used in route.ts to convert
// these back to JSON-schema for the tools/list MCP response.

import { z } from "zod";
import { listCustomersHandler } from "@/shared/lib/mcp/handlers/list-customers";
import { getProfileHandler } from "@/shared/lib/mcp/handlers/get-profile";
import { searchHandler } from "@/shared/lib/mcp/handlers/search";
import { getSourceHandler } from "@/shared/lib/mcp/handlers/get-source";
import { askHandler } from "@/shared/lib/mcp/handlers/ask";
import { findSymbolHandler } from "@/shared/lib/mcp/handlers/find-symbol";
import { listFilesHandler } from "@/shared/lib/mcp/handlers/list-files";
import { readFileHandler } from "@/shared/lib/mcp/handlers/read-file";
import { searchCodeHandler } from "@/shared/lib/mcp/handlers/search-code";
import { findReferencesHandler } from "@/shared/lib/mcp/handlers/find-references";
import type { McpToolDef } from "@/shared/lib/mcp/types";

// ---------------------------------------------------------------------------
// Input schemas (Zod)
// ---------------------------------------------------------------------------

const ListCustomersInput = z.object({}).strict();

const GetCustomerProfileInput = z.object({
  slug: z.string().describe("Customer-Slug, z.B. 'fischer-gmbh'"),
}).strict();

const SearchInput = z.object({
  slug: z.string().optional(),
  query: z.string(),
  topK: z.number().int().min(1).max(20).default(8).optional(),
});

const GetSourceInput = z.object({
  slug: z.string(),
  source: z.string().describe("z.B. 'src/Codeunit-80.SalesPost.al'"),
}).strict();

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
});

const AskInput = z.object({
  slug: z.string(),
  messages: z.array(MessageSchema).min(1),
  threadId: z.string().optional(),
});

const FindSymbolInput = z.object({
  slug: z.string(),
  name: z.string().describe(
    "Exakter Symbol-Name (case-sensitive), z.B. 'PostSalesLine' oder 'Sales Header'."
  ),
  type: z.array(z.string()).optional().describe(
    "Optional: Symbol-Typ(en) filtern, z.B. ['procedure', 'event']."
  ),
  parent: z.string().optional().describe(
    "Optional: nur Symbole innerhalb dieses Objekts (z.B. 'Sales Header')."
  ),
  includeObsolete: z.boolean().default(false).optional().describe(
    "Wenn true, auch obsoleted (ObsoleteState='Removed') Symbole einschließen."
  ),
  topK: z.number().int().min(1).max(50).default(20).optional(),
});

const ListFilesInput = z.object({
  slug: z.string(),
  pattern: z.string().optional().describe(
    "Glob, z.B. '*.Table.al', '**/Purchase*', 'Finance/**'"
  ),
  objectType: z.string().optional().describe(
    "Filter: 'table', 'codeunit', 'page', 'report', 'interface' etc."
  ),
  topK: z.number().int().min(1).max(500).default(200).optional(),
});

const ReadFileInput = z.object({
  slug: z.string(),
  path: z.string().describe("Pfad wie von find_symbol / list_files zurückgegeben"),
  lineStart: z.number().int().min(1).optional().describe("1-basiert, inklusiv"),
  lineEnd: z.number().int().min(1).optional().describe("1-basiert, inklusiv"),
});

const SearchCodeInput = z.object({
  slug: z.string(),
  query: z.string().describe(
    "Zu findende Zeichenkette(n), z.B. 'CalcSums SalesAmount'"
  ),
  topK: z.number().int().min(1).max(50).default(10).optional(),
});

const FindReferencesInput = z.object({
  slug: z.string(),
  name: z.string().describe("Symbol-Name, z.B. 'OnBeforePost' oder 'PostSalesLine'"),
  topK: z.number().int().min(1).max(50).default(20).optional(),
});

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

export const KNOWLEDGE_TOOLS: McpToolDef[] = [
  {
    name: "list_customers",
    description:
      "Liste aller Kunden, auf die der angemeldete Mitarbeiter Zugriff hat. Jeder Eintrag enthält Kurz-Infos (Slug, Name, BC-Version).",
    inputSchema: ListCustomersInput,
    handler: (_input, ctx) => listCustomersHandler(ctx),
    mutationClass: "read",
    tile: "knowledge",
    extractResultCount: (r) => (r as unknown[]).length,
  },
  {
    name: "get_customer_profile",
    description:
      "Holt das auto-generierte Profil (Branche, BC-Setup, Integrationen, Prozess-Diagramm) plus die Notizen eines Kunden.",
    inputSchema: GetCustomerProfileInput,
    handler: (input, ctx) => getProfileHandler(ctx, input as { slug: string }),
    mutationClass: "read",
    tile: "knowledge",
  },
  {
    name: "search",
    description:
      "Semantische Suche. Mit `slug` federated über Kunden-Index + Global-Patterns; ohne slug nur Global-Patterns. Für konzeptuelle Fragen ('wie funktioniert der Sales-Prozess?'). Für exakte Code-Lookups lieber find_symbol / search_code nutzen.",
    inputSchema: SearchInput,
    handler: (input, ctx) =>
      searchHandler(ctx, input as { slug?: string; query: string; topK?: number }),
    mutationClass: "read",
    tile: "knowledge",
    extractResultCount: (r) => (r as unknown[]).length,
  },
  {
    name: "get_source",
    description:
      "Holt den vollen Inhalt einer Quelle aus einem Kunden-Index (max 100KB, truncated-Flag bei Overflow).",
    inputSchema: GetSourceInput,
    handler: (input, ctx) =>
      getSourceHandler(ctx, input as { slug: string; source: string }),
    mutationClass: "read",
    tile: "knowledge",
  },
  {
    name: "ask",
    description:
      "Multi-Turn-Chat über das Wissen eines Kunden. Antwort plus Quellen-Zitate.",
    inputSchema: AskInput,
    handler: (input, ctx) =>
      askHandler(ctx, input as { slug: string; messages: Array<{ role: "user" | "assistant"; content: string }>; threadId?: string }),
    mutationClass: "read",
    tile: "knowledge",
    auditArgs: (input) => {
      const i = input as z.infer<typeof AskInput>;
      return { slug: i.slug, query: i.messages[i.messages.length - 1]?.content };
    },
  },
  {
    name: "find_symbol",
    description:
      "Deterministische Symbol-Suche: findet EXAKTE Procedures, Tables, Fields, Events etc. mit File:Line-Location. Queryt parallel den Kunden-Index UND den BC-Standard-Index der passenden Version (sobald der Kunde eine bc_version gesetzt hat). Jedes Ergebnis trägt ein `source`-Feld ('customer' oder 'bc_standard'). Gibt ein leeres Ergebnis zurück wenn das Symbol in beiden nicht existiert — NIE raten. Primäres Anti-Halluzinations-Tool.",
    inputSchema: FindSymbolInput,
    handler: (input, ctx) =>
      findSymbolHandler(ctx, input as { slug: string; name: string; type?: string | string[]; parent?: string; includeObsolete?: boolean; topK?: number }),
    mutationClass: "read",
    tile: "knowledge",
    auditArgs: (input) => {
      const i = input as z.infer<typeof FindSymbolInput>;
      return { slug: i.slug, query: i.name };
    },
    extractResultCount: (r) => {
      const result = r as { results: unknown[] };
      return result.results.length;
    },
  },
  {
    name: "list_files",
    description:
      "Listet alle bekannten Source-Files im Kunden-Index. Unterstützt Glob-Pattern ('*.Table.al', '**/Sales*') und Object-Typ-Filter. Für jedes File kommen Object-Info (Typ, ID, Name) + Symbol-Count zurück. Ideal als erster Orientierungs-Call bevor find_symbol / read_file.",
    inputSchema: ListFilesInput,
    handler: (input, ctx) =>
      listFilesHandler(ctx, input as { slug: string; pattern?: string; objectType?: string; topK?: number }),
    mutationClass: "read",
    tile: "knowledge",
    extractResultCount: (r) => {
      const result = r as { files: unknown[] };
      return result.files.length;
    },
  },
  {
    name: "read_file",
    description:
      "Holt den exakten Inhalt einer Datei, optional per Line-Range. Gibt found=false zurück wenn das File nicht indexiert ist — nie einen erfundenen Inhalt erzeugen. Max 100KB pro Response (truncated=true falls Overflow).",
    inputSchema: ReadFileInput,
    handler: (input, ctx) =>
      readFileHandler(ctx, input as { slug: string; path: string; lineStart?: number; lineEnd?: number }),
    mutationClass: "read",
    tile: "knowledge",
  },
  {
    name: "search_code",
    description:
      "Keyword-Suche (ripgrep-Stil) über den indizierten Code. Für 'ich weiß diese Zeichenkette steht irgendwo im Code' Suchen. Für semantische Fragen 'search' nutzen, für exakten Symbol-Lookup 'find_symbol'.",
    inputSchema: SearchCodeInput,
    handler: (input, ctx) =>
      searchCodeHandler(ctx, input as { slug: string; query: string; topK?: number }),
    mutationClass: "read",
    tile: "knowledge",
    extractResultCount: (r) => {
      const result = r as { hits: unknown[] };
      return result.hits.length;
    },
  },
  {
    name: "find_references",
    description:
      "Wo wird ein Symbol benutzt? Kombiniert strukturierte EventSubscriber-Treffer (aus Kunden-Symbol-Index UND BC-Standard-Symbol-Index der Kunden-Version) mit Keyword-Matches aus dem Kunden-Chunk-Index. Jeder Hit trägt `source` ('customer' oder 'bc_standard'). Dedupliziert nach File:Line.",
    inputSchema: FindReferencesInput,
    handler: (input, ctx) =>
      findReferencesHandler(ctx, input as { slug: string; name: string; topK?: number }),
    mutationClass: "read",
    tile: "knowledge",
    auditArgs: (input) => {
      const i = input as z.infer<typeof FindReferencesInput>;
      return { slug: i.slug, query: i.name };
    },
    extractResultCount: (r) => {
      const result = r as { hits: unknown[] };
      return result.hits.length;
    },
  },
];
