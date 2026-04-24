# DevOps — Work Items aus Dokument anlegen

## Zweck

Das Feature erzeugt aus einem oder mehreren Projekt-Dokumenten (Lastenheft, Konzept, Protokoll, Bilder mit Anforderungen) eine vollständige Azure-DevOps-Work-Item-Hierarchie (Epic → Feature → Requirement → Task → Test Case) und legt diese nach manueller Prüfung im gewählten DevOps-Projekt an. Zielgruppe sind Business Analysts und Projektleiter in RSM-BC/ERP-Projekten, die auf Basis einer Spezifikation schnell ein strukturiertes Backlog aufsetzen wollen, ohne jede Story einzeln abtippen zu müssen.

## User-Flow

1. `/devops` öffnen und in den Tab **"Aus Dokument"** wechseln.
2. Ein oder mehrere Dokumente hochladen (max. 10 Dateien, max. 30 MB gesamt).
3. Zielprojekt, Area Path und Iteration Path auswählen (einheitlich für den ganzen Upload).
4. Optional den Toggle **"Nur Test-Case-Titel"** setzen, wenn keine Schritte/Expected-Results generiert werden sollen.
5. Button **"Vorschlag generieren"** drücken — die Hierarchie streamt live in den Tree-View.
6. Im Tree-View Titel/Beschreibungen editieren, Knoten löschen oder Test-Case-Steps nachbearbeiten.
7. Button **"In DevOps anlegen"** drücken — die Items werden einzeln erstellt, ein Fortschrittsbalken zeigt den Status.

## Hierarchie

- **Epic** — strategisches Modul oder große funktionale Domäne (z. B. "Finanzbuchhaltung", "Lager").
- **Feature** — konkrete Capability innerhalb eines Epics (z. B. "Rechnungsfreigabe-Workflow").
- **Requirement** — klar abgrenzbares Funktions-Bundle (z. B. "Mehrstufige Freigaberegeln").
- **Task** — umsetzbare Entwicklungsaufgabe, 1-3 Tage Aufwand (z. B. "Codeunit für Freigabe-Routing implementieren").
- **Test Case** — Akzeptanztest pro Task mit Steps (`step` + `expected`) und optionalem Gesamtergebnis.

## Unterstützte Dateiformate

- PDF (`application/pdf`) — über `pdf-parse`, nur Text-Layer (kein OCR).
- Word (`.docx`) — über `mammoth`.
- PowerPoint (`.pptx`) — über `officeparser`.
- Bilder (`image/*`) — direkt als Base64 an das Multimodal-Modell.
- Text-Dateien (`text/*`, `application/json`, `.md`, `.txt`).

Limits: **max. 10 Dateien pro Upload**, **max. 30 MB Gesamtgröße**. Siehe `features/devops/lib/document-extractor.ts` (`MAX_FILES`, `MAX_TOTAL_BYTES`).

## API-Endpoints

### `POST /api/devops/from-document/analyze`

Nimmt die Dokumente entgegen und streamt den generierten Vorschlag zurück.

- **Content-Type:** `multipart/form-data`
- **Form-Fields:**
  - `files` — Dateien (mehrfach, siehe Limits).
  - `titleOnly` — `"true"` oder `"false"`, steuert Test-Case-Detailgrad.
- **Response:** Text-Stream aus `streamObject().toTextStreamResponse()` — inkrementelles JSON des `ProposalSchema`-Objekts (`epics[]`).
- **Response-Header (optional):** `x-skipped-files` — JSON-Array mit `{ filename, error }` für nicht lesbare Dateien.
- **Fehler 400:** `{ error: "No readable content in uploads", skipped }` wenn keine Datei Text oder Bild liefert.

### `POST /api/devops/from-document/create`

Legt den bestätigten Vorschlag in Azure DevOps an.

- **Content-Type:** `application/json`
- **Body:** `{ projectId, areaPath, iterationPath, proposal }` — `proposal` entspricht `ProposalSchema`.
- **Response:** NDJSON-Stream (`application/x-ndjson`).
  - Fortschritts-Events: `{ type: "progress", created: number, total: number, currentTitle: string }`
  - Abschluss-Event: `{ type: "done", successes: number[], failures: { title, error }[] }`

### `GET /api/devops/areas?projectId=<id>`

- **Response:** `string[]` — flache Liste aller Area Paths des Projekts (`"Project\\Area\\Sub"`).

### `GET /api/devops/iterations?projectId=<id>`

- **Response:** `string[]` — flache Liste aller Iteration Paths des Projekts.

## Env-Vars

| Variable | Zweck |
|---|---|
| `AZURE_FOUNDRY_GPT54_ENDPOINT` | Foundry-Endpoint der Datenzonen-compliant Ressource (GPT-5.4). |
| `AZURE_FOUNDRY_GPT54_DEPLOYMENT` | Deployment-Name von GPT-5.4 in dieser Ressource. |
| `AZURE_FOUNDRY_GPT54_API_KEY` | API-Key für die GPT-5.4-Foundry-Ressource. |
| `AZURE_FOUNDRY_CLAUDE_ENDPOINT` | (Optional) Foundry-Endpoint für Claude-Sonnet-4-6 — momentan kein Kontingent, daher inaktiv. |
| `AZURE_FOUNDRY_CLAUDE_DEPLOYMENT` | (Optional) Deployment-Name des Claude-Modells. |
| `AZURE_FOUNDRY_CLAUDE_API_KEY` | (Optional) API-Key für Foundry-Claude. |
| `DEVOPS_PROPOSAL_MODEL` | `gpt-5.4` (Default, Datenzonen-compliant) oder `gpt-4o`. |

Wenn die `AZURE_FOUNDRY_GPT54_*`-Variablen nicht gesetzt sind, fällt `streamProposal` automatisch auf `gpt-4o` zurück (Log-Warning `[devops-from-document] Falling back to gpt-4o: ...`). Für den User passiert dabei nichts Sichtbares, die Analyse läuft durch. Sobald Claude-Kontingent verfügbar ist, kann `DEVOPS_PROPOSAL_MODEL=claude-sonnet-4-6` gesetzt werden, um das Modell umzuschalten — der Code-Branch dafür ist erhalten.

## Code-Struktur

**UI-Komponenten** — `features/devops/components/from-document/`:
- `from-document-tab.tsx` — Tab-Container, hält State für Upload, Proposal, Projekt-Auswahl.
- `upload-config-block.tsx` — Drag-&-Drop, Projekt-/Area-/Iteration-Picker, Title-Only-Toggle.
- `generator-status.tsx` — Streaming-Status während `analyze`.
- `proposal-tree.tsx` — editierbarer Tree-View über das generierte Proposal.
- `proposal-node.tsx` — einzelner Knoten (Epic/Feature/Requirement/Task/Test Case) mit Inline-Editing.
- `test-case-editor.tsx` — Steps-Editor (step + expected Paare).
- `create-action-block.tsx` — "In DevOps anlegen"-Button mit NDJSON-Progress-Parser.

**Lib** — `features/devops/lib/`:
- `proposal-schema.ts` — Zod-Schemas + TS-Typen der gesamten Hierarchie.
- `document-extractor.ts` — Multi-Format-Extraktion, Limits, `buildConcatenatedText`.
- `proposal-generator.ts` — `streamProposal` mit System-Prompt + Fallback-Logik.

**API-Routen** — `app/api/devops/from-document/`:
- `analyze/route.ts` — Upload-Parsing + Stream-Response.
- `create/route.ts` — NDJSON-Stream, Pool-Concurrency 3 auf Epic-Ebene, XML-Steps-Serialisierung.

**Dazu** (erweitert): `app/api/devops/areas/route.ts`, `app/api/devops/iterations/route.ts`.

## Work-Item-Anlage im DevOps-Projekt

- **Einheitliche Zuordnung:** Alle Items eines Uploads landen im gewählten `System.AreaPath` und `System.IterationPath`. Mehrere Areas/Sprints pro Upload sind nicht vorgesehen.
- **State:** Jedes Item wird mit `System.State = "Proposed"` angelegt (Agile-Process-Default).
- **Parent-Links:** Epic → Feature → Requirement → Task werden hierarchisch per `System.LinkTypes.Hierarchy-Forward` verknüpft (über den `parentId`-Parameter von `createWorkItem`).
- **Test Cases:** Werden nicht hierarchisch, sondern per `Microsoft.VSTS.Common.TestedBy-Forward` an den zugehörigen Task gelinkt.
- **Test-Steps:** Werden als `Microsoft.VSTS.TCM.Steps`-XML serialisiert (`<steps>`/`<step>` mit `parameterizedString` pro Step + Expected).
- **Fehlerhandling:** Schlägt ein einzelnes Item fehl, wird der Fehler in `failures[]` gesammelt; die Pipeline läuft weiter, Unter-Items eines fehlgeschlagenen Parents werden übersprungen.

## Einschränkungen

- **Ephemer:** Das generierte Proposal wird nicht persistiert — Reload = Verlust.
- **Kein Rollback:** Bei Teilfehlern bleiben erfolgreich erstellte Items im DevOps-Projekt bestehen.
- **1 Area / 1 Iteration pro Upload:** Aufteilung auf mehrere Areas oder Sprints ist nicht möglich.
- **Keine Re-Generate-Funktion:** Bearbeitungen im Tree werden nicht erneut an die AI geschickt.
- **Kein Partial-Approve:** "In DevOps anlegen" erzeugt immer den gesamten sichtbaren Tree.
- **Kein OCR:** Gescannte PDFs ohne Text-Layer liefern keinen Inhalt.

## Troubleshooting

| Symptom | Ursache / Lösung |
|---|---|
| `No readable content in uploads` | PDF ohne Text-Layer oder Bild ohne erkennbaren Inhalt. PDF mit OCR vorverarbeiten oder Text-Export verwenden. |
| Log-Warning `AZURE_FOUNDRY_GPT54_* env vars are missing` | Fallback auf `gpt-4o` ist aktiv — kein User-Error, aber GPT-5.4-Datenzonen-Resource nicht erreichbar. Env-Vars in Azure App Service nachziehen. |
| Log-Warning `AZURE_FOUNDRY_CLAUDE_* env vars are missing` | Nur relevant wenn `DEVOPS_PROPOSAL_MODEL=claude-sonnet-4-6` gesetzt ist und Kontingent vorhanden ist. |
| Create-Fehler `Invalid field value` / `TF401320` | Process-Template des Projekts kennt den State `Proposed` nicht oder Work-Item-Type-Name weicht ab (Scrum nutzt `Product Backlog Item` statt `Requirement`). Aktuell ist das Mapping auf Agile-Process ausgelegt. |
| Stream bricht mitten im Generieren ab | Netzwerk-Timeout oder Foundry-Throttle. Seite neu laden und kleineren Upload versuchen. |
| Test Cases erscheinen nicht unter Task | Link-Typ `TestedBy-Forward` ist projektweit deaktiviert — im DevOps-Prozess aktivieren. |

## Spec & Plan

- Design-Spec: `docs/superpowers/specs/2026-04-23-devops-from-document-design.md`
- Implementierungs-Plan: `docs/superpowers/plans/2026-04-24-devops-from-document.md`
