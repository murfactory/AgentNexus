// shared/lib/mcp/tool-descriptions.ts
export const TOOL_DESCRIPTIONS = [
  {
    name: "list_customers",
    description: "Liste aller Kunden, auf die der angemeldete Mitarbeiter Zugriff hat. Jeder Eintrag enthält Kurz-Infos (Slug, Name, BC-Version).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_customer_profile",
    description: "Holt das auto-generierte Profil (Branche, BC-Setup, Integrationen, Prozess-Diagramm) plus die Notizen eines Kunden.",
    inputSchema: {
      type: "object", required: ["slug"],
      properties: { slug: { type: "string", description: "Customer-Slug, z.B. 'fischer-gmbh'" } },
    },
  },
  {
    name: "search",
    description: "Semantische Suche. Mit `slug` federated über Kunden-Index + Global-Patterns; ohne slug nur Global-Patterns.",
    inputSchema: {
      type: "object", required: ["query"],
      properties: {
        slug: { type: "string" },
        query: { type: "string" },
        topK: { type: "integer", minimum: 1, maximum: 20, default: 8 },
      },
    },
  },
  {
    name: "get_source",
    description: "Holt den vollen Inhalt einer Quelle aus einem Kunden-Index (max 100KB, truncated-Flag bei Overflow).",
    inputSchema: {
      type: "object", required: ["slug", "source"],
      properties: { slug: { type: "string" }, source: { type: "string", description: "z.B. 'src/Codeunit-80.SalesPost.al'" } },
    },
  },
  {
    name: "ask",
    description: "Multi-Turn-Chat über das Wissen eines Kunden. Antwort plus Quellen-Zitate.",
    inputSchema: {
      type: "object", required: ["slug", "messages"],
      properties: {
        slug: { type: "string" },
        messages: {
          type: "array", minItems: 1,
          items: {
            type: "object", required: ["role", "content"],
            properties: { role: { enum: ["user", "assistant"] }, content: { type: "string" } },
          },
        },
        threadId: { type: "string" },
      },
    },
  },
] as const;
