---
name: mcp-nexus
description: How to use the RSM Solution Nexus MCP tools. Lists all available tools by feature with input schemas and typical workflows.
---

# RSM Solution Nexus — MCP Tools

Total tools: **39**. Auto-generated from `shared/lib/mcp/tools/*.ts` — do NOT edit by hand. Re-run `npm run mcp:generate-docs` after any tool change.

## Authentication

All tools require a valid Entra ID Bearer token in the `Authorization` header. Users must also have MCP opt-in enabled (toggle in /settings) and the relevant feature tile assigned.

## Knowledge Base

### `list_customers`

Liste aller Kunden, auf die der angemeldete Mitarbeiter Zugriff hat. Jeder Eintrag enthält Kurz-Infos (Slug, Name, BC-Version).

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {},
  "additionalProperties": false
}
```

### `get_customer_profile`

Holt das auto-generierte Profil (Branche, BC-Setup, Integrationen, Prozess-Diagramm) plus die Notizen eines Kunden.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/profile`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string",
      "description": "Customer-Slug, z.B. 'fischer-gmbh'"
    }
  },
  "required": [
    "slug"
  ],
  "additionalProperties": false
}
```

### `search`

Semantische Suche. Mit `slug` federated über Kunden-Index + Global-Patterns; ohne slug nur Global-Patterns. Für konzeptuelle Fragen ('wie funktioniert der Sales-Prozess?'). Für exakte Code-Lookups lieber find_symbol / search_code nutzen.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `POST /api/public/v1/knowledge/search`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "query": {
      "type": "string"
    },
    "topK": {
      "default": 8,
      "type": "integer",
      "minimum": 1,
      "maximum": 20
    }
  },
  "required": [
    "query"
  ],
  "additionalProperties": false
}
```

### `get_source`

Holt den vollen Inhalt einer Quelle aus einem Kunden-Index (max 100KB, truncated-Flag bei Overflow).

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/sources/{source}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "source": {
      "type": "string",
      "description": "z.B. 'src/Codeunit-80.SalesPost.al'"
    }
  },
  "required": [
    "slug",
    "source"
  ],
  "additionalProperties": false
}
```

### `ask`

Multi-Turn-Chat über das Wissen eines Kunden. Antwort plus Quellen-Zitate.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `POST /api/public/v1/knowledge/customers/{slug}/ask`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "messages": {
      "minItems": 1,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "role": {
            "type": "string",
            "enum": [
              "user",
              "assistant"
            ]
          },
          "content": {
            "type": "string"
          }
        },
        "required": [
          "role",
          "content"
        ],
        "additionalProperties": false
      }
    },
    "threadId": {
      "type": "string"
    }
  },
  "required": [
    "slug",
    "messages"
  ],
  "additionalProperties": false
}
```

### `find_symbol`

Deterministische Symbol-Suche: findet EXAKTE Procedures, Tables, Fields, Events etc. mit File:Line-Location. Queryt parallel den Kunden-Index UND den BC-Standard-Index der passenden Version (sobald der Kunde eine bc_version gesetzt hat). Jedes Ergebnis trägt ein `source`-Feld ('customer' oder 'bc_standard'). Gibt ein leeres Ergebnis zurück wenn das Symbol in beiden nicht existiert — NIE raten. Primäres Anti-Halluzinations-Tool.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/symbols/{name}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "name": {
      "type": "string",
      "description": "Exakter Symbol-Name (case-sensitive), z.B. 'PostSalesLine' oder 'Sales Header'."
    },
    "type": {
      "description": "Optional: Symbol-Typ(en) filtern, z.B. ['procedure', 'event'].",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "parent": {
      "description": "Optional: nur Symbole innerhalb dieses Objekts (z.B. 'Sales Header').",
      "type": "string"
    },
    "includeObsolete": {
      "description": "Wenn true, auch obsoleted (ObsoleteState='Removed') Symbole einschließen.",
      "default": false,
      "type": "boolean"
    },
    "topK": {
      "default": 20,
      "type": "integer",
      "minimum": 1,
      "maximum": 50
    }
  },
  "required": [
    "slug",
    "name"
  ],
  "additionalProperties": false
}
```

### `list_files`

Listet alle bekannten Source-Files im Kunden-Index. Unterstützt Glob-Pattern ('*.Table.al', '**/Sales*') und Object-Typ-Filter. Für jedes File kommen Object-Info (Typ, ID, Name) + Symbol-Count zurück. Ideal als erster Orientierungs-Call bevor find_symbol / read_file.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/files`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "pattern": {
      "description": "Glob, z.B. '*.Table.al', '**/Purchase*', 'Finance/**'",
      "type": "string"
    },
    "objectType": {
      "description": "Filter: 'table', 'codeunit', 'page', 'report', 'interface' etc.",
      "type": "string"
    },
    "topK": {
      "default": 200,
      "type": "integer",
      "minimum": 1,
      "maximum": 500
    }
  },
  "required": [
    "slug"
  ],
  "additionalProperties": false
}
```

### `read_file`

Holt den exakten Inhalt einer Datei, optional per Line-Range. Gibt found=false zurück wenn das File nicht indexiert ist — nie einen erfundenen Inhalt erzeugen. Max 100KB pro Response (truncated=true falls Overflow).

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/source-file`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "path": {
      "type": "string",
      "description": "Pfad wie von find_symbol / list_files zurückgegeben"
    },
    "lineStart": {
      "description": "1-basiert, inklusiv",
      "type": "integer",
      "minimum": 1,
      "maximum": 9007199254740991
    },
    "lineEnd": {
      "description": "1-basiert, inklusiv",
      "type": "integer",
      "minimum": 1,
      "maximum": 9007199254740991
    }
  },
  "required": [
    "slug",
    "path"
  ],
  "additionalProperties": false
}
```

### `search_code`

Keyword-Suche (ripgrep-Stil) über den indizierten Code. Für 'ich weiß diese Zeichenkette steht irgendwo im Code' Suchen. Für semantische Fragen 'search' nutzen, für exakten Symbol-Lookup 'find_symbol'.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `POST /api/public/v1/knowledge/customers/{slug}/search-code`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "query": {
      "type": "string",
      "description": "Zu findende Zeichenkette(n), z.B. 'CalcSums SalesAmount'"
    },
    "topK": {
      "default": 10,
      "type": "integer",
      "minimum": 1,
      "maximum": 50
    }
  },
  "required": [
    "slug",
    "query"
  ],
  "additionalProperties": false
}
```

### `find_references`

Wo wird ein Symbol benutzt? Kombiniert strukturierte EventSubscriber-Treffer (aus Kunden-Symbol-Index UND BC-Standard-Symbol-Index der Kunden-Version) mit Keyword-Matches aus dem Kunden-Chunk-Index. Jeder Hit trägt `source` ('customer' oder 'bc_standard'). Dedupliziert nach File:Line.

- **Mutation class:** `read`
- **Required tile:** `knowledge`
- **REST mirror:** `GET /api/public/v1/knowledge/customers/{slug}/references/{name}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "slug": {
      "type": "string"
    },
    "name": {
      "type": "string",
      "description": "Symbol-Name, z.B. 'OnBeforePost' oder 'PostSalesLine'"
    },
    "topK": {
      "default": 20,
      "type": "integer",
      "minimum": 1,
      "maximum": 50
    }
  },
  "required": [
    "slug",
    "name"
  ],
  "additionalProperties": false
}
```

## Workspace

### `workspace_list_todos`

List the caller's todos, plus shared todos. Filterable by status ('open'|'done'|'all'), project ID, and date range.

- **Mutation class:** `read`
- **Required tile:** `workspace`
- **REST mirror:** `GET /api/public/v1/workspace/todos`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "status": {
      "default": "open",
      "type": "string",
      "enum": [
        "open",
        "done",
        "all"
      ]
    },
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "range": {
      "type": "object",
      "properties": {
        "from": {
          "type": "string",
          "format": "date-time",
          "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
        },
        "to": {
          "type": "string",
          "format": "date-time",
          "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
        }
      },
      "additionalProperties": false
    }
  },
  "required": [
    "status"
  ],
  "additionalProperties": false
}
```

### `workspace_create_todo`

Create a todo. Visibility 'personal' (default) is only visible to the caller; 'shared' is visible to others with the workspace tile (only the author can edit).

- **Mutation class:** `write`
- **Required tile:** `workspace`
- **REST mirror:** `POST /api/public/v1/workspace/todos`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "title": {
      "type": "string",
      "minLength": 1,
      "maxLength": 500
    },
    "dueDate": {
      "type": "string",
      "format": "date-time",
      "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
    },
    "visibility": {
      "default": "personal",
      "type": "string",
      "enum": [
        "personal",
        "shared"
      ]
    },
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    }
  },
  "required": [
    "title",
    "visibility"
  ],
  "additionalProperties": false
}
```

### `workspace_update_todo`

Update a todo (mark done/open, change due date). Only the author may update.

- **Mutation class:** `write`
- **Required tile:** `workspace`
- **REST mirror:** `PATCH /api/public/v1/workspace/todos/{todoId}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "todoId": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    },
    "status": {
      "type": "string",
      "enum": [
        "open",
        "done"
      ]
    },
    "dueDate": {
      "anyOf": [
        {
          "type": "string",
          "format": "date-time",
          "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
        },
        {
          "type": "null"
        }
      ]
    }
  },
  "required": [
    "todoId"
  ],
  "additionalProperties": false
}
```

### `workspace_list_notes`

List notes (own + shared).

- **Mutation class:** `read`
- **Required tile:** `workspace`
- **REST mirror:** `GET /api/public/v1/workspace/notes`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "visibility": {
      "default": "all",
      "type": "string",
      "enum": [
        "personal",
        "shared",
        "all"
      ]
    }
  },
  "required": [
    "visibility"
  ],
  "additionalProperties": false
}
```

### `workspace_create_note`

Create a note.

- **Mutation class:** `write`
- **Required tile:** `workspace`
- **REST mirror:** `POST /api/public/v1/workspace/notes`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "title": {
      "type": "string",
      "minLength": 1,
      "maxLength": 500
    },
    "content": {
      "type": "string"
    },
    "visibility": {
      "default": "personal",
      "type": "string",
      "enum": [
        "personal",
        "shared"
      ]
    }
  },
  "required": [
    "title",
    "content",
    "visibility"
  ],
  "additionalProperties": false
}
```

### `workspace_list_projects`

List projects visible to the caller. Filter 'over_budget' returns only projects where actual hours exceed budgeted hours.

- **Mutation class:** `read`
- **Required tile:** `workspace`
- **REST mirror:** `GET /api/public/v1/workspace/projects`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "filter": {
      "default": "all",
      "type": "string",
      "enum": [
        "all",
        "over_budget",
        "internal",
        "external"
      ]
    }
  },
  "required": [
    "filter"
  ],
  "additionalProperties": false
}
```

### `workspace_get_time_summary`

Time hours summary for the caller. Scope: by customer slug OR by project ID. Range: ISO date strings.

- **Mutation class:** `read`
- **Required tile:** `workspace`
- **REST mirror:** `POST /api/public/v1/workspace/time/summary`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "anyOf": [
    {
      "type": "object",
      "properties": {
        "customerSlug": {
          "type": "string"
        },
        "range": {
          "type": "object",
          "properties": {
            "from": {
              "type": "string",
              "format": "date-time",
              "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
            },
            "to": {
              "type": "string",
              "format": "date-time",
              "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
            }
          },
          "required": [
            "from",
            "to"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "customerSlug",
        "range"
      ],
      "additionalProperties": false
    },
    {
      "type": "object",
      "properties": {
        "projectId": {
          "type": "string",
          "format": "uuid",
          "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
        },
        "range": {
          "type": "object",
          "properties": {
            "from": {
              "type": "string",
              "format": "date-time",
              "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
            },
            "to": {
              "type": "string",
              "format": "date-time",
              "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
            }
          },
          "required": [
            "from",
            "to"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "projectId",
        "range"
      ],
      "additionalProperties": false
    }
  ]
}
```

### `workspace_log_time`

Log a time entry against a work-package. Caller must be on the project team.

- **Mutation class:** `write`
- **Required tile:** `workspace`
- **REST mirror:** `POST /api/public/v1/workspace/time/entries`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "workPackageId": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    },
    "description": {
      "type": "string",
      "minLength": 1,
      "maxLength": 1000
    },
    "durationMinutes": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 1440
    },
    "date": {
      "type": "string",
      "format": "date-time",
      "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?(?:Z))$"
    }
  },
  "required": [
    "workPackageId",
    "description",
    "durationMinutes"
  ],
  "additionalProperties": false
}
```

## DevOps

### `devops_list_my_work_items`

List Azure DevOps work items assigned to the caller. Optionally filter by state (e.g. 'Active', 'Resolved', 'Closed').

- **Mutation class:** `read`
- **Required tile:** `devops`
- **REST mirror:** `GET /api/public/v1/devops/work-items`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "state": {
      "type": "string"
    }
  },
  "additionalProperties": false
}
```

### `devops_get_work_item`

Get a single Azure DevOps work item by its integer ID, including full field details.

- **Mutation class:** `read`
- **Required tile:** `devops`
- **REST mirror:** `GET /api/public/v1/devops/work-items/{id}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "id": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    }
  },
  "required": [
    "id"
  ],
  "additionalProperties": false
}
```

### `devops_create_work_item`

Create a new Azure DevOps work item (Bug, Task, User Story, Feature, or Epic) in a project.

- **Mutation class:** `write`
- **Required tile:** `devops`
- **REST mirror:** `POST /api/public/v1/devops/work-items`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "type": {
      "type": "string",
      "enum": [
        "Bug",
        "Task",
        "User Story",
        "Feature",
        "Epic"
      ]
    },
    "title": {
      "type": "string",
      "minLength": 1,
      "maxLength": 255
    },
    "description": {
      "type": "string"
    },
    "parentId": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    },
    "assignee": {
      "type": "string"
    },
    "project": {
      "type": "string"
    }
  },
  "required": [
    "type",
    "title"
  ],
  "additionalProperties": false
}
```

### `devops_update_work_item`

Update an existing Azure DevOps work item — change its state or reassign it.

- **Mutation class:** `write`
- **Required tile:** `devops`
- **REST mirror:** `PATCH /api/public/v1/devops/work-items/{id}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "id": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    },
    "state": {
      "type": "string"
    },
    "assignee": {
      "type": "string"
    }
  },
  "required": [
    "id"
  ],
  "additionalProperties": false
}
```

### `devops_list_queries`

List saved Azure DevOps queries accessible to the caller.

- **Mutation class:** `read`
- **Required tile:** `devops`
- **REST mirror:** `GET /api/public/v1/devops/queries`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {},
  "additionalProperties": false
}
```

### `devops_clone_work_item`

Clone an existing Azure DevOps work item, optionally into a different project, with optional field overrides.

- **Mutation class:** `write`
- **Required tile:** `devops`
- **REST mirror:** `POST /api/public/v1/devops/work-items/{id}/clone`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "id": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    },
    "targetProject": {
      "type": "string"
    },
    "options": {
      "type": "object",
      "propertyNames": {
        "type": "string"
      },
      "additionalProperties": {}
    }
  },
  "required": [
    "id"
  ],
  "additionalProperties": false
}
```

## Resource Planner

### `resource_planner_list_customers_for_user`

Projects (with their customer name) a user can be allocated to — active or planned status. Defaults to the caller; setting userEmail to another user requires admin role.

- **Mutation class:** `read`
- **Required tile:** `resource-planner`
- **REST mirror:** `GET /api/public/v1/resource-planner/customers`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "userEmail": {
      "type": "string",
      "format": "email",
      "pattern": "^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"
    }
  },
  "additionalProperties": false
}
```

### `resource_planner_get_week`

Allocations for the given ISO week (e.g. '2026-W20'). Returns all allocation rows with project + customer info and a totalHours sum. Defaults to caller; setting userEmail requires admin role.

- **Mutation class:** `read`
- **Required tile:** `resource-planner`
- **REST mirror:** `GET /api/public/v1/resource-planner/weeks/{week}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "week": {
      "type": "string",
      "pattern": "^\\d{4}-W\\d{2}$"
    },
    "userEmail": {
      "type": "string",
      "format": "email",
      "pattern": "^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"
    }
  },
  "required": [
    "week"
  ],
  "additionalProperties": false
}
```

### `resource_planner_allocate`

Create a weekly allocation for a project or absence type. projectId (UUID) is required for allocationType='project'. Setting userEmail to another user requires admin role. hours must be in 0.25 increments (max 60).

- **Mutation class:** `write`
- **Required tile:** `resource-planner`
- **REST mirror:** `POST /api/public/v1/resource-planner/allocations`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "week": {
      "type": "string",
      "pattern": "^\\d{4}-W\\d{2}$"
    },
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "allocationType": {
      "type": "string",
      "enum": [
        "project",
        "vacation",
        "sick",
        "holiday",
        "training",
        "internal"
      ]
    },
    "hours": {
      "type": "number",
      "exclusiveMinimum": 0,
      "maximum": 60
    },
    "note": {
      "type": "string",
      "maxLength": 500
    },
    "userEmail": {
      "type": "string",
      "format": "email",
      "pattern": "^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"
    }
  },
  "required": [
    "week",
    "hours"
  ],
  "additionalProperties": false
}
```

### `resource_planner_update_allocation`

Modify hours (and optionally note) on an existing allocation. Only the allocation owner or an admin may update.

- **Mutation class:** `write`
- **Required tile:** `resource-planner`
- **REST mirror:** `PATCH /api/public/v1/resource-planner/allocations/{allocationId}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "allocationId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "hours": {
      "type": "number",
      "exclusiveMinimum": 0,
      "maximum": 60
    },
    "note": {
      "anyOf": [
        {
          "type": "string",
          "maxLength": 500
        },
        {
          "type": "null"
        }
      ]
    }
  },
  "required": [
    "allocationId",
    "hours"
  ],
  "additionalProperties": false
}
```

### `resource_planner_delete_allocation`

Remove an allocation permanently. Destructive — cannot be undone. Only the allocation owner or an admin may delete.

**DESTRUCTIVE — confirm with user before calling. Cannot be undone.**

- **Mutation class:** `write`
- **Required tile:** `resource-planner`
- **REST mirror:** `DELETE /api/public/v1/resource-planner/allocations/{allocationId}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "allocationId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    }
  },
  "required": [
    "allocationId"
  ],
  "additionalProperties": false
}
```

## Projektplaner

### `projektplaner_list_projects`

List all projects in the Projektplaner. Returns id (UUID), name, customer, status, manager, dates and budget. Optionally filter by status ('planned'|'active'|'paused'|'done'|'archived').

- **Mutation class:** `read`
- **Required tile:** `projektplaner`
- **REST mirror:** `GET /api/public/v1/projektplaner/projects`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "status": {
      "type": "string",
      "enum": [
        "planned",
        "active",
        "paused",
        "done",
        "archived"
      ]
    }
  },
  "additionalProperties": false
}
```

### `projektplaner_get_status`

Get the latest weekly status report for a project (traffic-light indicators for overall, schedule, budget, scope, resources) plus a list of recent snapshots.

- **Mutation class:** `read`
- **Required tile:** `projektplaner`
- **REST mirror:** `GET /api/public/v1/projektplaner/projects/{id}/status`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    }
  },
  "required": [
    "projectId"
  ],
  "additionalProperties": false
}
```

### `projektplaner_list_phases`

List the timeline phases (mobilization, design, implementation, deployment, go-live) for a project, each with start/end week dates.

- **Mutation class:** `read`
- **Required tile:** `projektplaner`
- **REST mirror:** `GET /api/public/v1/projektplaner/projects/{id}/phases`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    }
  },
  "required": [
    "projectId"
  ],
  "additionalProperties": false
}
```

### `projektplaner_list_risks_decisions`

List open (and optionally all) risks and decisions for a project. Risks include impact level and mitigation; decisions include due date. Both come from the Projektplaner database (not Azure DevOps).

- **Mutation class:** `read`
- **Required tile:** `projektplaner`
- **REST mirror:** `GET /api/public/v1/projektplaner/projects/{id}/risks-decisions`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "includeClosedMitigated": {
      "type": "boolean"
    }
  },
  "required": [
    "projectId"
  ],
  "additionalProperties": false
}
```

### `projektplaner_create_snapshot`

Save an immutable status snapshot for a project (equivalent to pressing 'Speichern' on the Status tab). The current ProjectWeeklyStatus row is frozen into ProjectStatusSnapshots. Requires an existing weekly status report for today's date — pass reportDate (ISO YYYY-MM-DD, must be a Monday) to target a specific week. The PPT will be queued for background rendering automatically.

- **Mutation class:** `write`
- **Required tile:** `projektplaner`
- **REST mirror:** `POST /api/public/v1/projektplaner/snapshots`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "reportDate": {
      "type": "string",
      "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
    }
  },
  "required": [
    "projectId"
  ],
  "additionalProperties": false
}
```

### `projektplaner_export_ppt`

Trigger async PPT export for a project. If snapshotId is provided, uses that snapshot; otherwise uses the latest snapshot. Returns a jobId — poll mcp_get_job(jobId) for status. Result contains blobUrl when done. Note: App Service request timeout (~230 s) does not affect the async job since it runs fire-and-forget.

- **Mutation class:** `write`
- **Required tile:** `projektplaner`
- **REST mirror:** `POST /api/public/v1/projektplaner/exports/ppt`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "projectId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    },
    "snapshotId": {
      "type": "integer",
      "exclusiveMinimum": 0,
      "maximum": 9007199254740991
    }
  },
  "required": [
    "projectId"
  ],
  "additionalProperties": false
}
```

## Diagram Generator

### `diagram_generator_create`

Generate a Mermaid diagram from a natural-language description. Creates a new diagram session, sends the description to the AI, and returns the generated Mermaid code synchronously (<10 s). Supported types: flowchart, sequence, class, state, er, gantt, pie, journey, mindmap.

- **Mutation class:** `write`
- **Required tile:** `diagram-generator`
- **REST mirror:** `POST /api/public/v1/diagram-generator/diagrams`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "description": {
      "type": "string",
      "minLength": 1,
      "maxLength": 2000,
      "description": "Natural-language description of the diagram to generate."
    },
    "type": {
      "default": "flowchart",
      "description": "Preferred Mermaid diagram type. Defaults to 'flowchart'.",
      "type": "string",
      "enum": [
        "flowchart",
        "sequence",
        "class",
        "state",
        "er",
        "gantt",
        "pie",
        "journey",
        "mindmap"
      ]
    }
  },
  "required": [
    "description",
    "type"
  ],
  "additionalProperties": false
}
```

### `diagram_generator_list_recent`

List the caller's most recent diagram sessions (own sessions only, sorted by last-updated). Each entry includes the session ID, title, diagram type, and current Mermaid code.

- **Mutation class:** `read`
- **Required tile:** `diagram-generator`
- **REST mirror:** `GET /api/public/v1/diagram-generator/diagrams`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "limit": {
      "default": 10,
      "description": "Maximum number of sessions to return. Default: 10, max: 50.",
      "type": "integer",
      "minimum": 1,
      "maximum": 50
    }
  },
  "required": [
    "limit"
  ],
  "additionalProperties": false
}
```

### `diagram_generator_export_png`

Render a Mermaid diagram to PNG using RSM Ebner Stolz corporate styling (Kroki renderer). Provide either a raw 'mermaid' string or a 'sessionId' (UUID) to look up the code from an existing session. Returns a base64 data-URI (data:image/png;base64,...).

- **Mutation class:** `write`
- **Required tile:** `diagram-generator`
- **REST mirror:** `POST /api/public/v1/diagram-generator/diagrams/png`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "anyOf": [
    {
      "type": "object",
      "properties": {
        "mermaid": {
          "type": "string",
          "minLength": 1,
          "description": "Raw Mermaid diagram code to render."
        }
      },
      "required": [
        "mermaid"
      ],
      "additionalProperties": false
    },
    {
      "type": "object",
      "properties": {
        "sessionId": {
          "type": "string",
          "format": "uuid",
          "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$",
          "description": "UUID of an existing diagram session whose current code will be rendered."
        }
      },
      "required": [
        "sessionId"
      ],
      "additionalProperties": false
    }
  ]
}
```

## Generic

### `mcp_get_job`

Poll the status of an async MCP job (e.g. projektplaner_export_ppt). Returns status ('pending'|'done'|'failed'), result payload when done, or error text when failed. The job must belong to the caller.

- **Mutation class:** `read`
- **Required tile:** `*`
- **REST mirror:** `GET /api/public/v1/jobs/{jobId}`
- **Input schema:**
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "jobId": {
      "type": "string",
      "format": "uuid",
      "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"
    }
  },
  "required": [
    "jobId"
  ],
  "additionalProperties": false
}
```

## Error Codes

| Code | HTTP | Meaning | Action |
|---|---|---|---|
| `mcp_opt_in_required` | 403 | User must enable MCP in /settings | Surface to user; do not retry |
| `tile_forbidden` | 403 | User lacks the feature tile | Surface to user; do not retry |
| `resource_not_owned` | 403 | User does not own this resource | Surface to user; do not retry |
| `not_found` | 404 | ID/slug does not exist | Check `hint` field for valid values |
| `validation_failed` | 422 | Input does not match schema | Fix args, retry |
| `rate_limited` | 429 | Rate-limit bucket empty | Wait `retryAfterSec`, then retry |

## Async Jobs

Tools that return `{ jobId, status: 'pending' }` run asynchronously. Poll `mcp_get_job({ jobId })` until `status` is `'done'` or `'failed'`. Suggested poll interval: 5 s.