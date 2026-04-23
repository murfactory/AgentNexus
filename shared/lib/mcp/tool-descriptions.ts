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
    description: "Semantische Suche. Mit `slug` federated über Kunden-Index + Global-Patterns; ohne slug nur Global-Patterns. Für konzeptuelle Fragen ('wie funktioniert der Sales-Prozess?'). Für exakte Code-Lookups lieber find_symbol / search_code nutzen.",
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
  {
    name: "find_symbol",
    description: "Deterministische Symbol-Suche: findet EXAKTE Procedures, Tables, Fields, Events etc. mit File:Line-Location. Queryt parallel den Kunden-Index UND den BC-Standard-Index der passenden Version (sobald der Kunde eine bc_version gesetzt hat). Jedes Ergebnis trägt ein `source`-Feld ('customer' oder 'bc_standard'). Gibt ein leeres Ergebnis zurück wenn das Symbol in beiden nicht existiert — NIE raten. Primäres Anti-Halluzinations-Tool.",
    inputSchema: {
      type: "object", required: ["slug", "name"],
      properties: {
        slug: { type: "string" },
        name: { type: "string", description: "Exakter Symbol-Name (case-sensitive), z.B. 'PostSalesLine' oder 'Sales Header'. Der Extractor behält die kanonische Schreibweise; falsche Groß-/Kleinschreibung gibt ein leeres Ergebnis." },
        type: {
          type: "array",
          items: { type: "string" },
          description: "Optional: Symbol-Typ(en) filtern, z.B. ['procedure', 'event']. Einzel-Typ als ein-Element-Array: ['table']."
        },
        parent: { type: "string", description: "Optional: nur Symbole innerhalb dieses Objekts (z.B. 'Sales Header')." },
        includeObsolete: { type: "boolean", default: false, description: "Wenn true, auch obsoleted (ObsoleteState='Removed') Symbole einschließen." },
        topK: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      },
    },
  },
  {
    name: "list_files",
    description: "Listet alle bekannten Source-Files im Kunden-Index. Unterstützt Glob-Pattern ('*.Table.al', '**/Sales*') und Object-Typ-Filter. Für jedes File kommen Object-Info (Typ, ID, Name) + Symbol-Count zurück. Ideal als erster Orientierungs-Call bevor find_symbol / read_file.",
    inputSchema: {
      type: "object", required: ["slug"],
      properties: {
        slug: { type: "string" },
        pattern: { type: "string", description: "Glob, z.B. '*.Table.al', '**/Purchase*', 'Finance/**'" },
        objectType: { type: "string", description: "Filter: 'table', 'codeunit', 'page', 'report', 'interface' etc." },
        topK: { type: "integer", minimum: 1, maximum: 500, default: 200 },
      },
    },
  },
  {
    name: "read_file",
    description: "Holt den exakten Inhalt einer Datei, optional per Line-Range. Gibt found=false zurück wenn das File nicht indexiert ist — nie einen erfundenen Inhalt erzeugen. Max 100KB pro Response (truncated=true falls Overflow).",
    inputSchema: {
      type: "object", required: ["slug", "path"],
      properties: {
        slug: { type: "string" },
        path: { type: "string", description: "Pfad wie von find_symbol / list_files zurückgegeben" },
        lineStart: { type: "integer", minimum: 1, description: "1-basiert, inklusiv" },
        lineEnd: { type: "integer", minimum: 1, description: "1-basiert, inklusiv" },
      },
    },
  },
  {
    name: "search_code",
    description: "Keyword-Suche (ripgrep-Stil) über den indizierten Code. Für 'ich weiß diese Zeichenkette steht irgendwo im Code' Suchen. Für semantische Fragen 'search' nutzen, für exakten Symbol-Lookup 'find_symbol'.",
    inputSchema: {
      type: "object", required: ["slug", "query"],
      properties: {
        slug: { type: "string" },
        query: { type: "string", description: "Zu findende Zeichenkette(n), z.B. 'CalcSums SalesAmount'" },
        topK: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
    },
  },
  {
    name: "find_references",
    description: "Wo wird ein Symbol benutzt? Kombiniert strukturierte EventSubscriber-Treffer (aus Kunden-Symbol-Index UND BC-Standard-Symbol-Index der Kunden-Version) mit Keyword-Matches aus dem Kunden-Chunk-Index. Jeder Hit trägt `source` ('customer' oder 'bc_standard'). Dedupliziert nach File:Line.",
    inputSchema: {
      type: "object", required: ["slug", "name"],
      properties: {
        slug: { type: "string" },
        name: { type: "string", description: "Symbol-Name, z.B. 'OnBeforePost' oder 'PostSalesLine'" },
        topK: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      },
    },
  },
] as const;
