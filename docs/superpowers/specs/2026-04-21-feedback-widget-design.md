# Feedback-Widget — Design

**Datum:** 2026-04-21
**Status:** Spec (MVP)
**Scope:** In-App Bug-Report- / Feature-Request-Widget, das GHE-Issues anlegt.

## Ziel

Ein Feedback-Link im Footer auf jeder Seite hinter dem Login. Öffnet einen Dialog, in dem der User einen Bug melden oder Feature wünschen kann — mit optionalem Screenshot. Submit legt ein Issue in `RSM-Digital-Solutions/RSM-Solution-Nexus` (GHE) an und sammelt automatisch technischen Kontext (URL, User, Browser, Viewport, letzte Console-Logs), damit nicht jedes zweite Issue ein Rückfrage-Pingpong wird.

## Nicht-Ziele

- Auto-Fixing von Issues (siehe Phase 2 unten — eigener Spec).
- Anonymes Feedback (nur eingeloggte User).
- Edit/Delete eigener Issues aus der App heraus.
- Issue-Browser / Status-Tracking in der App.

## User-Flow

1. User auf beliebiger Seite im eingeloggten Bereich → klickt `💬 Feedback senden` im Footer.
2. Dialog öffnet mit zwei Tabs: `🐞 Bug` | `✨ Feature-Wunsch`.
3. User füllt Titel + Beschreibung (bei Bug: zwei Felder — "Was funktioniert nicht?" + "Was hast du erwartet?"), hängt optional Screenshot an.
4. Kontext-Preview (eingeklappt) zeigt, was automatisch mitgeht — user kann aufklappen.
5. Submit → Loading-State → Success-State mit Issue-Nummer + Link.
6. Bei Fehler: Fehlermeldung + Retry-Button, Form bleibt befüllt.

## Architektur

### Komponenten-Baum

```
app/[locale]/layout.tsx
├── ConsoleBufferProvider          (Client, patcht console.* in Ringbuffer)
│   └── {children}
└── Footer (neu)
    └── FeedbackButton             (Client)
        └── FeedbackDialog         (Radix Dialog, Client)
            ├── TypeTabs
            ├── FormFields (bug | feature)
            ├── ScreenshotUpload
            ├── ContextPreview (collapsible)
            └── SubmitState (idle | loading | success | error)
```

### Dateien (neu/geändert)

| Pfad | Zweck |
|---|---|
| `features/feedback/components/feedback-footer.tsx` | Server-Komponente, rendert Footer + Button (nur wenn `session?.user` existiert) |
| `features/feedback/components/feedback-button.tsx` | Client, triggert Dialog |
| `features/feedback/components/feedback-dialog.tsx` | Client, Form + Submit |
| `features/feedback/components/screenshot-upload.tsx` | Client, File-Input + Drag-Drop + Preview |
| `features/feedback/lib/console-buffer.tsx` | Client-Provider, patcht `console.log/warn/error/info` in 50-Eintrag Ringbuffer, `useConsoleBuffer()` Hook |
| `features/feedback/lib/collect-context.ts` | Pure Helper, baut Kontext-Objekt aus `window`, `navigator`, `console-buffer`, Session |
| `features/feedback/lib/types.ts` | Shared Types (`FeedbackType`, `FeedbackPayload`, `FeedbackContext`) |
| `app/api/feedback/github-issue/route.ts` | POST-Endpoint, Multipart, erstellt Issue |
| `app/[locale]/layout.tsx` | Footer + `ConsoleBufferProvider` einhängen |
| `messages/de.json` + `messages/en.json` | Neue i18n-Strings unter `feedback.*` |

Bestehender `app/api/feedback/route.ts` (RAG-Thumbs) bleibt unangetastet — der neue Endpoint liegt bewusst eine Ebene tiefer unter `github-issue/` und kollidiert nicht.

### Datenfluss

```
[Browser]                                  [Server]                   [GHE]
FeedbackDialog
  ├─ collectContext()  ──── payload ────►  POST /api/feedback/github-issue
  └─ screenshot File    (multipart)          │
                                             ├─ auth() check
                                             ├─ parseMultipart (busboy)
                                             ├─ if screenshot:
                                             │   └─ octokit.createOrUpdateFileContents
                                             │      → .feedback-attachments/YYYY-MM/<uuid>.<ext>
                                             │      → raw-URL
                                             ├─ buildIssueBody(payload, rawUrl)
                                             └─ octokit.issues.create
                                                (labels: user-feedback + bug|feature-request)
                                                                       │
                                             ◄─────── issue ──────────┘
                                             │
◄──── { issueUrl, issueNumber } ────────────┘
```

## Komponenten-Details

### ConsoleBufferProvider

Client-Provider, wird einmal in `[locale]/layout.tsx` innerhalb `SessionProvider` eingehängt. In `useEffect` beim Mount:

- Speichert Original-Refs zu `console.log/warn/error/info`
- Überschreibt sie mit Wrapper, der Original ruft **und** in Ringbuffer (Array, max 50 Einträge) pusht
- Eintrag-Form: `{ ts: number, level: 'log'|'warn'|'error'|'info', args: string[] }` (args via `safeStringify` — max 500 Zeichen pro Arg, Circular-Refs → `"[Circular]"`)
- Cleanup-Fn stellt Originale wieder her
- Context exponiert `getBuffer(): ConsoleEntry[]` (Snapshot-Copy, nicht live)

Gründe für Ringbuffer + `useEffect`-Mount:
- Kein SSR — nur relevant für User-Interaktionen
- 50 Einträge reichen für Fehlerkontext, halten Issue-Body lesbar

### FeedbackDialog

Radix `Dialog` (bereits im Projekt via `@radix-ui/react-dialog`). States als Discriminated Union:

```ts
type DialogState =
  | { phase: 'idle' }
  | { phase: 'submitting' }
  | { phase: 'success'; issueUrl: string; issueNumber: number }
  | { phase: 'error'; message: string }
```

Tabs per Radix `Tabs`, Form plain controlled inputs (kein React Hook Form — zu wenig Felder, Projekt nutzt es noch nicht).

Validation client-side:
- Titel required, min 5 / max 120 Zeichen
- Description required, min 10 Zeichen
- Screenshot: PNG/JPG/WebP, max 5 MB

Bei `success`: Inhalt wird getauscht gegen Success-Card mit Icon + Text + "Issue öffnen"-Link. Close-Button resettet State zurück auf `idle` für den nächsten Submit.

### ScreenshotUpload

- Drag-Drop-Zone + `<input type="file" accept="image/png,image/jpeg,image/webp">`
- Bei File: Preview-Thumbnail via `URL.createObjectURL`, X-Button zum Entfernen
- Kein Bildbearbeitung (Crop/Annotate) im MVP

### API: POST /api/feedback/github-issue

**Request** (multipart/form-data):
```
type: "bug" | "feature"
title: string
whatBroke?: string      (bug only)
expected?: string       (bug only)
description?: string    (feature only)
context: string         (JSON-stringified FeedbackContext)
screenshot?: File       (optional, PNG/JPG/WebP, max 5 MB)
```

**Context Shape:**
```ts
interface FeedbackContext {
  url: string;                   // window.location.href
  pathname: string;
  locale: 'de' | 'en';
  viewport: { w: number; h: number };
  userAgent: string;
  timestamp: string;              // ISO
  consoleLogs: ConsoleEntry[];   // last 50
}
```

**Response (200):**
```json
{ "issueUrl": "https://...", "issueNumber": 42 }
```

**Response (4xx/5xx):** `{ "error": "message" }`

**Server-Logik:**
1. `const session = await auth(); if (!session?.user) → 401`
2. Parse multipart mit `busboy` (schon im Projekt)
3. Validate Felder (gleiche Regeln wie client, defensiv)
4. Screenshot, falls vorhanden:
   - Name: `.feedback-attachments/${YYYY-MM}/${uuid}.${ext}`
   - Via `githubService` Octokit: `createOrUpdateFileContents` auf `FEEDBACK_GITHUB_REPO` (default `RSM-Digital-Solutions/RSM-Solution-Nexus`), Branch `main`
   - Raw-URL: `${AUTH_GITHUB_ENTERPRISE_URL}/raw/RSM-Digital-Solutions/RSM-Solution-Nexus/main/.feedback-attachments/YYYY-MM/<uuid>.<ext>`
5. Issue-Body bauen (siehe unten)
6. `octokit.rest.issues.create({ owner, repo, title, body, labels })`
   - Title-Prefix: `[Bug]` oder `[Feature]` (helper `formatTitle(type, title)`)
   - Labels: `['user-feedback', type === 'bug' ? 'bug' : 'feature-request']`
7. Response

**Issue-Body-Template (Markdown):**
```markdown
> Gemeldet von **{name}** (<{email}>) am {timestamp}

## {Was funktioniert nicht? | Beschreibung}
{whatBroke | description}

## Was hast du erwartet?        <!-- nur bei Bug -->
{expected}

## Screenshot
![Screenshot]({rawUrl})           <!-- nur wenn uploaded -->

<details>
<summary>Technischer Kontext</summary>

- **URL:** {url}
- **Locale:** {locale}
- **Viewport:** {w}×{h}
- **User-Agent:** {userAgent}
- **Timestamp:** {timestamp}

### Letzte Console-Logs
```
[{ts}] {level}: {args}
...
```
</details>

---
_Automatisch erstellt via Feedback-Widget._
```

### Konfiguration (Env)

| Var | Default | Zweck |
|---|---|---|
| `FEEDBACK_GITHUB_REPO` | `RSM-Digital-Solutions/RSM-Solution-Nexus` | `<owner>/<repo>` für Issues + Attachment-Commits |
| `GITHUB_TOKEN` | bestehend | Auth — Token braucht `repo` Scope im Ziel-Repo (Issues + Contents Write) |
| `AUTH_GITHUB_ENTERPRISE_URL` | bestehend | GHE-Basis-URL (auto-detected von `githubService`) |

Keine neuen Infrastruktur-Teile (kein Blob, keine DB-Migration).

## Error-Handling

| Fehler | Verhalten |
|---|---|
| Kein Session-User | 401 + Client zeigt "Bitte einloggen" — sollte nicht vorkommen (Footer nur bei Login sichtbar) |
| Kein `GITHUB_TOKEN` | 500 mit klarer Message; geloggt via `console.error` — wird von Admin sofort bemerkt |
| Screenshot > 5 MB | Client lehnt ab, bevor Upload; Server checkt defensiv |
| GHE-API-Fehler (Rate-Limit / 5xx) | Issue-Creation fehlgeschlagen → User sieht Fehler + Retry. Kein Auto-Retry server-seitig im MVP |
| Screenshot-Upload ok, Issue-Create fehlgeschlagen | Orphan-File bleibt liegen. Akzeptiert für MVP; bei Bedarf Cleanup-Job später |
| Ungültiges Multipart | 400 + Message |

## Sicherheit / Datenschutz

- Nur eingeloggte User (`auth()` Check).
- Console-Logs können Tokens/PII enthalten → im Issue-Body-Template unter `<details>` versteckt, aber **nicht gefiltert**. Akzeptiert für internes Tool (Repo ist nicht öffentlich), Hinweis-Text im Dialog: _"Technische Infos werden mitgesendet — keine sensiblen Daten in die Konsole schreiben."_
- Screenshot landet im `main`-Branch des Repos — ebenfalls nicht öffentlich. Akzeptiert.
- Rate-Limit: kein App-seitiges Rate-Limit im MVP (GHE-Token-Limit reicht für Testphase). Falls missbraucht, später via Middleware.

## i18n

Neue Keys unter `feedback.*`:
```
feedback.footerLink         "Feedback senden" / "Send feedback"
feedback.dialog.title       "Feedback" (beide Sprachen)
feedback.type.bug           "🐞 Bug"
feedback.type.feature       "✨ Feature-Wunsch" / "✨ Feature request"
feedback.field.title        "Titel" / "Title"
feedback.field.whatBroke    "Was funktioniert nicht?" / "What isn't working?"
feedback.field.expected     "Was hast du erwartet?" / "What did you expect?"
feedback.field.description  "Beschreibung" / "Description"
feedback.screenshot.label   "Screenshot (optional)"
feedback.screenshot.dropHint "Bild hier ablegen oder klicken" / "Drop image or click"
feedback.context.label      "Automatisch mitgesendet" / "Sent automatically"
feedback.context.privacy    "Keine sensiblen Daten in die Konsole schreiben." / "Don't log sensitive data to the console."
feedback.submit             "Absenden" / "Submit"
feedback.submitting         "Wird gesendet..." / "Submitting..."
feedback.success.title      "Danke!" / "Thanks!"
feedback.success.body       "Dein Feedback wurde als Issue #{n} aufgenommen und wird schnellstmöglich bearbeitet." / "Your feedback was captured as issue #{n} and will be handled as soon as possible."
feedback.success.link       "Issue auf GitHub öffnen →" / "Open issue on GitHub →"
feedback.error.title        "Fehler" / "Error"
feedback.error.retry        "Nochmal versuchen" / "Try again"
```

## Testing

Projekt hat keine Test-Suite — Verifikation manuell via Dev-Server:

1. `SKIP_AUTH=true npm run dev`
2. Beliebige Seite öffnen, Footer sichtbar, Button klickbar
3. Bug-Flow: Tab `Bug`, Titel + beide Felder befüllen, Screenshot hochladen, Absenden → Issue in GHE prüfen (Titel, Labels, Body, Bild sichtbar)
4. Feature-Flow: Tab `Feature`, Titel + Beschreibung, kein Screenshot → Issue prüfen
5. Validation: leerer Titel → Fehler client-seitig; 6 MB Screenshot → Fehler
6. Console-Log-Capture: Vor Absenden `console.error("test")` in DevTools → Issue-Body enthält den Eintrag
7. Network-Failure simulieren (DevTools Offline) → Fehler-State + Retry funktioniert
8. i18n: DE und EN-Locale beide prüfen

## Phase 2 — Auto-Fix (separater Spec folgt)

Eigenständiger Poller/Runner auf bestehender Azure VM, **nicht** Teil des Dev-Boards:

- Cron (z.B. alle 5 min): GHE-Issues in `RSM-Solution-Nexus` mit Label `user-feedback` und ohne Label `auto-fix-running` / `auto-fix-done` / `needs-human` pullen
- Pro Issue: Claude Code CLI auf der VM mit Issue-Body als Prompt starten, Branch `auto-fix/issue-{n}` anlegen
- Bei Erfolg: Commit + PR → merge auf `main` → Auto-Deploy Staging → Issue-Kommentar mit Commit/PR-Link, Label `auto-fix-done`, Issue schließen
- Bei Unsicherheit/Komplexität: nur Kommentar + Label `needs-human`

Nicht-Ziele für Phase 2: UI in der App, Dev-Board-Integration, Produktiv-Deploy automatisch.

Eigener Spec wird vor Implementierung geschrieben.

## Offene Punkte (bewusst offen gelassen)

- **PII-Filter für Console-Logs:** aktuell nicht gefiltert. Falls im Betrieb Tokens auftauchen, später regex-basierten Redactor ergänzen.
- **Orphan-Screenshot-Cleanup:** falls Issue-Create nach Screenshot-Upload fehlschlägt, bleibt File im Repo. Bei Bedarf Cleanup-Skript in `scripts/`.
- **Throttling:** keine App-Seite. Beobachten; bei Missbrauch nachziehen.
