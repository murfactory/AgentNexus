# Diagram Generator — Design

**Date:** 2026-04-17
**Status:** Proposed
**Feature key:** `diagram-generator`

## Summary

Neues Feature im Nexus: eine Seite, auf der User per AI-Chat Mermaid-Diagramme erstellen, iterativ verfeinern und in hoher Qualität als Bild/Vektor exportieren können (analog Mermaid Live Editor). Sessions werden pro User persistiert und lassen sich jederzeit wieder öffnen und weiter bearbeiten.

## Goals

- Multi-Turn Chat mit AI zur Generierung und Iteration von Mermaid-Code
- Live-Preview des Diagramms mit Zoom/Pan
- Downloads in hoher Qualität: PNG (2x), SVG, Copy-to-Clipboard; Bonus: `.mmd` Source
- Persistierte Sessions mit Auto-Titel, Umbenennen, Löschen, Typ-Badge, Suche
- Direkte Editierbarkeit des Mermaid-Codes (neben Chat) für schnelle Feinjustierungen
- User-scoped: jeder User sieht nur seine eigenen Sessions

## Non-Goals (YAGNI)

- Session-Favoriten/Tags/Ordner
- Session-Sharing zwischen Usern, Collaborative-Editing
- Versions-History der Diagramme (Chat-Historie ist de facto History)
- PDF-Export (SVG deckt den Anwendungsfall)
- Eigenes Diagramm-Typ-Select als Pflichtfeld (Typ wird aus AI-Output abgeleitet)
- Custom Mermaid-Themes
- Nutzung von Tool-/Function-Calls (reine Text-Generation)

## Architecture & File Structure

### Feature-Ordner

```
features/diagram-generator/
  components/
    diagram-dashboard.tsx        # 3-Spalten-Layout, Orchestrator
    sessions-sidebar.tsx         # Linke Spalte: Session-Liste, Suche, "+ Neu"
    chat-panel.tsx               # Mittlere Spalte: Messages + Input + Settings-Popover
    canvas-panel.tsx             # Rechte Spalte: Preview + Downloads + Code-Editor
    mermaid-preview.tsx          # Isolierter Renderer (client-only, dynamic import)
  lib/
    types.ts                     # DiagramSession, DiagramMessage, DiagramType
    mermaid-export.ts            # SVG/PNG/Clipboard/.mmd Exporter
    parse-mermaid.ts             # Extrahiert ```mermaid Codeblock + leitet Typ ab
    prompts.ts                   # System-Prompt für AI
    store.ts                     # Zustand-Store (Sessions, Messages, Canvas-State)
```

### Routes

- Page: `app/[locale]/diagram-generator/page.tsx`
- APIs:
  - `app/api/diagram-generator/sessions/route.ts` — `GET` (list), `POST` (create)
  - `app/api/diagram-generator/sessions/[id]/route.ts` — `GET`, `PATCH` (rename / update-code), `DELETE`
  - `app/api/diagram-generator/sessions/[id]/messages/route.ts` — `GET` (history), `POST` (chat + Stream)

### Dashboard-Tile

Eintrag in `features/landing/components/landing-page.tsx`:

```ts
{ key: "diagram-generator", href: "/diagram-generator", icon: "📊", tileKey: "DiagramGenerator", color: "purple" }
```

Farbe `purple` ist im bestehenden Palette-Set noch frei.

## Data Model

Neue Migration in `shared/lib/db/migrations/` (nächste freie Nummer).

### `diagram_sessions`

| Spalte | Typ | Zweck |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER PRIMARY KEY` | Session-ID |
| `user_id` | `NVARCHAR(255)` (indexed) | Besitzer (user-scoped) |
| `title` | `NVARCHAR(500)` | Auto-Titel aus erstem Prompt, manuell umbenennbar |
| `diagram_type` | `NVARCHAR(50)` | `flowchart` / `sequence` / `class` / `state` / `er` / `gantt` / `pie` / `journey` / `other` |
| `current_code` | `NVARCHAR(MAX)` | Letzter gültiger Mermaid-Code (schneller Open ohne Replay) |
| `model` | `NVARCHAR(100)` | Zuletzt verwendetes Modell |
| `created_at` | `DATETIME2` | |
| `updated_at` | `DATETIME2` (indexed DESC) | Sortierung nach letzter Aktivität |

### `diagram_messages`

| Spalte | Typ | Zweck |
|---|---|---|
| `id` | `UNIQUEIDENTIFIER PRIMARY KEY` | |
| `session_id` | `UNIQUEIDENTIFIER` (FK → `diagram_sessions`, indexed) | |
| `role` | `NVARCHAR(20)` | `user` / `assistant` |
| `content` | `NVARCHAR(MAX)` | Prompt-Text bzw. komplette AI-Response inkl. Codeblock |
| `mermaid_code` | `NVARCHAR(MAX) NULL` | Aus Assistant-Response extrahiert; `NULL` wenn keiner drin oder Rolle=user |
| `created_at` | `DATETIME2` | |

**Manuelle Code-Edits im Canvas-Editor:** Aktualisieren **nur** `diagram_sessions.current_code` per PATCH, erzeugen **keinen** neuen Chat-Eintrag. So bleibt der Chat-Verlauf eine reine Mensch-AI-Konversation, und der Canvas zeigt immer `current_code`.

## UI Layout — 3 Columns

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ← Zurück    Diagram Generator                                 [Language] │
├──────────────┬──────────────────────────┬────────────────────────────────┤
│ Sessions     │ Chat                     │ Canvas                         │
│              │                          │                    [⚙] [⬇ PNG] │
│ [🔍 Suche]   │ Badge: flowchart         │                    [⬇ SVG] [⧉] │
│ [+ Neu]      │ "Login-Flow mit Entra"   │                                │
│              │                          │   ┌──────────────────────┐     │
│ ▸ Login-Flow │ 👤 Erstelle Flowchart... │   │                      │     │
│   flowchart  │                          │   │   [Mermaid SVG]      │     │
│   vor 2min   │ 🤖 Hier dein Diagramm:   │   │   zoom/pan enabled   │     │
│              │ ```mermaid ...```        │   │                      │     │
│ ▸ API-Arch   │ [chip "Diagramm update"] │   └──────────────────────┘     │
│   class      │                          │                                │
│   gestern    │ [✏️ Umbenennen] [🗑]     │ ─── Code ───────── [▾ ausklap] │
│              │                          │ flowchart TD                   │
│              ├──────────────────────────┤   A[Start] --> B{Auth?}        │
│              │ [Textarea]        [📤]   │   ...                          │
│              │ (Shift+Enter = Zeile)    │                                │
└──────────────┴──────────────────────────┴────────────────────────────────┘
     280px              flex ~40%                   flex ~60%
```

### Sessions-Spalte (links, ~280px)

- Sticky Header: Suchfeld (Filter nach Titel), Button "+ Neue Session"
- Kacheln: Titel, Diagram-Type-Badge (farbcodiert), relative Zeit
- Aktive Session highlighted (cyan Border)
- Hover-Aktionen: Rename, Delete
- Scrollbar bei >100 Sessions; Pagination nur falls nötig

### Chat-Spalte (mittig)

- Oben: aktueller Session-Titel (inline editierbar on click)
- ScrollArea mit Messages:
  - User-Message normal rendern
  - Assistant-Message: Prosa normal rendern, aber Mermaid-Codeblock durch Chip "Diagramm aktualisiert" ersetzen (Code ist im Canvas sichtbar, sonst doppelt)
- Streaming-Indikator während AI antwortet
- Unten: Textarea + Send-Button; Settings-Zahnrad öffnet Popover mit:
  - Modell-Dropdown (Default aus Doc-Generator übernommen: `azure-openai`)
  - Optionaler Diagramm-Typ-Hint für die nächste Antwort

### Canvas-Spalte (rechts, flex)

- Toolbar: Zoom-Controls (Fit / 100% / + / −), Download-Buttons:
  - PNG (2x Retina)
  - SVG
  - Copy-to-Clipboard (PNG)
  - Kebab-Menü für `.mmd` Source-Download und Hintergrund-Mode (App-Dark `#0B1120` / transparent)
- Preview-Bereich mit Pan/Zoom via CSS-Transforms (Wheel = Zoom, Drag = Pan)
- Collapsible Code-Editor darunter: Mermaid-Syntax, Debounce 500ms → Re-Render + PATCH `current_code`
- Error-State: Invalid Mermaid → roter Panel im Canvas mit Exception-Message

### Empty & Responsive States

- Leer (keine Session): CTA im Center/Right-Bereich "Beschreibe dein Diagramm, um zu starten"
- `< 1024px`: Sessions-Sidebar als Drawer (Burger-Toggle), Chat/Canvas als Tabs

## AI Chat & Mermaid Handling

### System-Prompt

Kurz, zielführend:

- "Antworte immer mit einem gültigen Mermaid-Codeblock in \`\`\`mermaid Fences. Optional davor 1–2 Sätze Erklärung zur Änderung. Keine weiteren Code-Fences im selben Block."
- Kontext: letzter `current_code` wird als "Aktueller Stand" mitgesendet — AI baut darauf auf statt from scratch.
- Settings-Popover-Hint ("Diagramm-Typ: sequence") wird als User-Instruktion angehängt, falls gesetzt.

### Request-Flow (POST `/sessions/[id]/messages`)

1. Auth-Check via `auth()` + `requireTileAccess('diagram-generator')` + Ownership-Check (`session.user_id === user.id`)
2. User-Message speichern
3. Chat-History laden + System-Prompt + aktueller Code → AI-Provider via Vercel AI SDK (Model aus Request oder Session-Default)
4. Response via `streamText` zum Client streamen, parallel Buffer aufbauen
5. Nach vollständiger Response:
   - `parse-mermaid.ts` extrahiert ersten ```mermaid-Block
   - Gefunden: `diagram_messages` speichern mit `mermaid_code`, `diagram_sessions.current_code` + `diagram_type` + `updated_at` aktualisieren
   - Nicht gefunden: Message trotzdem speichern (`mermaid_code=null`), Canvas zeigt weiter alten Code; UI zeigt Hinweis "AI hat diesmal keinen neuen Code geliefert"
6. Bei **erster** User-Message asynchron: Titel-Generierung via günstigem Modell (~60 Zeichen) → PATCH Session, fire-and-forget

### Diagram-Type-Detection

Regex auf erstes Nicht-Whitespace-Wort im Mermaid-Code, gemappt auf Enum (`flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|journey|...`). Default `other`.

### Fehlerbehandlung

- AI-Fehler (Provider down, Rate-Limit): User-Message bleibt gespeichert, Toast "Generierung fehlgeschlagen, nochmal versuchen?"
- Invalid Mermaid in Response: Code wird trotzdem gespeichert; Canvas-Renderer fängt Parse-Fehler ab und zeigt rote Fehlermeldung + Code — User kann im Editor fixen oder AI bitten, zu korrigieren.

## Client-Side Rendering & Exports

### Library

- Neue Dependency: `mermaid` (v11.x)
- Dynamic Import in `mermaid-preview.tsx` via `next/dynamic` mit `ssr: false`
- Init: `mermaid.initialize({ startOnLoad: false, theme: 'dark', securityLevel: 'loose' })`

### Render-Zyklus

- `current_code` (Store) → `mermaid.render(id, code)` → SVG-String
- SVG in Container injecten, Original-SVG-Element in Ref halten (für Exports)
- Debounce 300ms beim Code-Edit, um nicht bei jedem Tastendruck zu rendern
- Try/catch um Parse-Fehler → roter Panel mit Message

### Zoom / Pan

- State im Zustand-Store: `{ zoom, panX, panY }`
- Wheel → Zoom (Faktor 1.1), Mouse-Drag → Pan
- Toolbar-Buttons: Fit / 100% / + / −

### Exports (`lib/mermaid-export.ts`)

| Format | Methode |
|---|---|
| SVG | SVG-Element serialisieren, Fonts inline als `style` einbetten, als `Blob` downloaden |
| PNG | SVG → `<img>` → `<canvas>` (Target-Width = SVG-Width × 2) → `canvas.toBlob('image/png')` → Download |
| Clipboard | PNG-Blob → `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])`, Fallback-Toast bei alten Browsern |
| .mmd | Plain-Text-Download des `current_code` |

**Dateiname:** `{slug(session.title)}-{diagram_type}.{ext}` (z.B. `login-flow-flowchart.svg`).

**Qualität:** Für PNG werden `width` + `height` Attribute am SVG vor dem Canvas-Render gesetzt (nicht nur ViewBox), damit große Diagramme nicht matschig werden. Hintergrund-Toggle: App-Dark `#0B1120` oder transparent (Dropdown im Download-Kebab-Menü).

**Font-Embedding:** Font-Families werden vor der Serialisierung als `style` inlined (kein externer `<link>`), damit SVG außerhalb der App (z.B. Word) korrekt rendert. Fallback: System-Sans.

## State Management

Zustand-Store in `features/diagram-generator/lib/store.ts`:

- `sessions: DiagramSession[]` (Liste für Sidebar)
- `activeSessionId: string | null`
- `messages: DiagramMessage[]` (für aktive Session)
- `currentCode: string` (Canvas-Quelle, separater State für schnelles Edit/Re-Render)
- `isStreaming: boolean`
- `canvasState: { zoom, panX, panY }`

Thunks: `loadSessions()`, `openSession(id)`, `createSession()`, `sendMessage(text)`, `updateCode(code)` (debounced PATCH), `renameSession(id, title)`, `deleteSession(id)`.

Daten-Flow: UI → Store-Action → API-Call → Store-Update → Re-Render. SSE-Stream für Chat-Response pusht Chunks direkt in `messages[last].content`.

## Permissions

- Tile-Registry: neuer Eintrag `diagram-generator`, Default `true` für alle Rollen (generisches Tool, kein sensibler Inhalt)
- API-Routes: `auth()` + `requireTileAccess('diagram-generator')` + Ownership-Check bei Session-Zugriff
- Migration setzt den Tile für bestehende Workspaces per Default aktiv

## i18n

Strings in `messages/de.json` und `messages/en.json`:

- `Tiles.DiagramGenerator.{title,description,cta}` — Dashboard-Kachel
- `DiagramGenerator.*` — UI-Namespace (Placeholder, Buttons, Errors, Session-Actions, Leer-Zustand)

UI-Texte Deutsch (User-facing), Code-Kommentare Englisch (per CLAUDE.md).

## Test-Strategie

Keine Test-Suite im Projekt — Verifikation via Dev-Server und manuelle Checks:

- Session anlegen, Chat senden, Mermaid-Response rendert
- Code manuell editieren → Canvas-Update + Persistenz
- Alle drei Downloads (PNG / SVG / Clipboard) + `.mmd`
- Rename + Delete Session
- Mermaid-Parse-Fehler (künstlich kaputter Code) → roter Error-Panel
- Responsive `< 1024px`: Drawer + Tabs
- `test-login.mjs` erweitern um `/diagram-generator` für Screenshot-Smoke-Test

## Offene Detail-Entscheidungen (Implementierung)

- Migration-Nummer: nächste freie in `shared/lib/db/migrations/`
- Model-Defaults: Liste aus Doc-Generator (`MODELS`-Array) übernehmen, Default `azure-openai`
- Session-Limit im Sidebar-Feed: letzte 100; Pagination nur falls nötig
