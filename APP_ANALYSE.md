# RSM Solution Nexus – Vollständige App-Analyse

## Inhaltsverzeichnis
1. [App-Übersicht](#1-app-übersicht)
2. [Alle Features im Detail](#2-alle-features-im-detail)
3. [Browser-Testpläne für KI-Testing](#3-browser-testpläne-für-ki-testing)
4. [Verbesserungsvorschläge](#4-verbesserungsvorschläge)

---

## 1. App-Übersicht

**Name:** RSM Solution Nexus – Digital Solutions OS
**Stack:** Next.js 16 + React 19 + Azure SQL + LangGraph + Azure OpenAI
**Zweck:** KI-gestütztes Betriebssystem für Business Central AL-Entwicklung, DevOps-Management und Multi-Agent-Orchestrierung.

**Module (7 Hauptkacheln auf der Landing Page):**
| # | Modul | Route | Beschreibung |
|---|-------|-------|-------------|
| 1 | Workspace | `/workspace` | Todos, Notizen, Projekte, Zeiterfassung, Dashboard, Team & Kapazität |
| 2 | AL-App Factory | `/chat` | KI-Chat → Anforderungsanalyse → Proposal → AL-Code-Generierung → GitHub Repo |
| 3 | DevOps & Project | `/devops` | Work Items klonen, Queries verwalten, Projektstrukturen synchronisieren |
| 4 | Agent Factory | `/factory` | Visueller Workflow-Builder (React Flow) für Agent-Pipelines |
| 5 | Knowledge Base | `/knowledge` | PDF/Code-Upload, Azure AI Search Indexierung, RAG-Chat |
| 6 | Agent Squad | `/agents` | 7 spezialisierte KI-Agenten mit Session-Management |
| 7 | Dev Board | `/dev-board` | Kanban-Board mit DevOps-Sync, KI-Analyse, Claude Code Automation |

**Auth:** NextAuth v5 mit GitHub Enterprise + Microsoft Entra ID, RBAC (admin/developer/viewer)
**DB:** Azure SQL mit Row-Level Security, manuelle Migrationen

---

## 2. Alle Features im Detail

### 2.1 Landing Page (`/`)
- **Kachel-Grid** mit 7 Feature-Tiles
- **Tile-Permissions** – sichtbare Tiles basierend auf User-Rolle (API: `/api/workspace/tile-permissions`)
- **Admin-Panel** (nur für Admins) – Button "Benutzer verwalten" oben rechts
- **UserBadge** – Anzeige des eingeloggten Users (Name, Avatar)
- **Settings-Button** – Navigation zu `/settings`

### 2.2 Workspace (`/workspace`)
6 Tabs mit jeweils eigenem Panel:

#### Tab 1: Aufgaben (Todos)
- Todos erstellen mit Titel, Fälligkeitsdatum, Sichtbarkeit (persönlich/geteilt)
- Todos als erledigt markieren / wiederherstellen
- Todos löschen
- Filter nach Sichtbarkeit
- Projekt-Zuordnung optional
- **API:** `GET/POST/PATCH/DELETE /api/workspace/todos`

#### Tab 2: Notizen (Notes)
- Notizen erstellen/bearbeiten mit Titel + Inhalt
- Sichtbarkeit: persönlich oder geteilt
- Notizen löschen
- **API:** `GET/POST/DELETE /api/workspace/notes`

#### Tab 3: Projekte (Projects)
- Projekte anlegen mit Name, Beschreibung, intern/extern, Budget (Stunden + Betrag)
- Arbeitspakete (Work Packages) pro Projekt
- Features unter Arbeitspaketen mit Budget, Deadline, DevOps-Verlinkung
- Budget-Auslastung (geplant vs. tatsächlich)
- **API:** `GET/POST/PATCH/DELETE /api/workspace/projects`, `/work-packages`, `/features`

#### Tab 4: Zeiterfassung (Time Tracking)
- Timer starten/stoppen
- Manuelle Einträge (Beschreibung, Arbeitspaket, Start, Dauer)
- Wochen-/Monatsansicht mit Offset-Navigation
- Einträge bearbeiten (Beschreibung, ONS, interne Notiz, Hauptleistung)
- Einträge löschen
- Excel-Export der Zeiteinträge
- E-Mail-Versand des Reports via Microsoft Graph
- **API:** `GET/POST/PATCH/DELETE /api/workspace/time-entries`, `/export`, `/send-report`

#### Tab 5: Dashboard
- Projektübersicht mit Budget-Tracking
- Phasen-Aufschlüsselung (Mobilisierung, Design, Implementierung, Deployment)
- Team-Member Hour Splits
- Nutzungsprozente
- **API:** `GET /api/workspace/dashboard`

#### Tab 6: Team & Kapazität
- Team-Mitglieder verwalten (E-Mail, Name, Wochenstunden, Rolle, Stundensatz)
- Kapazitätsplanung pro Monat/Projekt
- Workload-Tracking (billable vs. total)
- **API:** `GET/POST/DELETE /api/workspace/team`, `GET/POST/DELETE /api/workspace/capacity`

### 2.3 AL-App Factory (`/chat`)
Mehrstufiger KI-gestützter App-Erstellungsprozess:

1. **Consultant-Chat** – Anforderungen sammeln durch Konversation
2. **Proposal-Generierung** – Strukturiertes JSON mit Tabellen, Seiten, Codeunits, Enums, Mermaid-Diagramm
3. **Proposal-Review** – ProposalViewer zeigt Vorschlag, Benutzer kann verfeinern
4. **Blueprint-Editor** – Feinabstimmung des technischen Blueprints
5. **Code-Generierung** – AL-Code via Claude Code oder Template-Generator
6. **GitHub-Repo-Erstellung** – Automatisch aus Template, Code wird gepusht
7. **Build-Monitoring** – AL-Go Workflow-Status wird gepollt (bis 5 Min)
8. **Terminal-Output** – Echtzeit-Logs der Erstellung

- **API:** `POST /api/generate` (4 Modi: consultant/proposal/code/refine), `POST /api/factory/create-app`

### 2.4 DevOps & Project (`/devops`)
DevOpsDashboard mit 3 Hauptfunktionen:

#### Work Items klonen
- Quellprojekt wählen
- Work Items als Baum anzeigen (hierarchisch)
- Items auswählen zum Klonen
- Ziel: neues oder bestehendes Projekt
- Iteration/Area-Strukturen mitklonen
- User-Zuordnung beibehalten
- **API:** `GET /api/devops/projects`, `GET /api/devops/workitems`, `POST /api/devops/workitems`

#### Query-Verwaltung
- Zielprojekt wählen
- Gespeicherte Queries laden
- Mehrfachauswahl und Löschen
- **API:** `GET/DELETE /api/devops/queries`

#### Struktur-Sync
- Iterations-/Area-Struktur von Quell- zu Zielprojekt synchronisieren
- **API:** `GET /api/devops/structure`, `POST /api/devops/structure`

### 2.5 Agent Factory (`/factory`)
Visueller Workflow-Builder:

#### Listenansicht
- Alle Workflows als Tabelle (Name, Status, letzte Nutzung, Ausführungen)
- Neuen Workflow erstellen

#### Editor-Ansicht
- **Node Palette** (links) – Verfügbare Node-Typen zum Drag&Drop:
  - `agent`, `action`, `trigger`, `logic_router`
  - Microsoft: `ms_devops`, `ms_business_central`, `ms_github`, `ms_word`, `ms_excel`, `ms_outlook`, `ms_teams`, `ms_sharepoint`, `ms_planner`, `ms_code`
  - Spezial: `split_in_batches`, `binary_to_json`, `response`
- **Canvas** (Mitte) – React Flow mit Nodes und Edges
- **Properties Panel** (rechts) – Node-Konfiguration bei Single-Click
- **Node Editor Modal** – Detaillierte Konfiguration bei Double-Click
- Nodes verbinden durch Edge-Ziehen
- Nodes löschen mit Backspace/Delete
- Workflow speichern
- **API:** `GET/POST /api/workflows`, `POST /api/factory/execute`

### 2.6 Knowledge Base (`/knowledge`)
3 Tabs:

#### Upload
- Dateien hochladen (PDF, AL, MD, TXT, JSON, XML, ZIP)
- Ziel-Index wählen oder neuen erstellen
- Deep-Analysis-Toggle für semantisches Chunking
- Echtzeit-Upload-Logs (SSE Stream)
- Bestehende Dateien mit Dokumentanzahl anzeigen
- Dateien/Archive löschen mit Bestätigungsdialog
- **API:** `POST/GET/DELETE /api/knowledge-base`

#### Explore
- Dateien nach Index durchsuchen
- ZIP-Archive gruppiert anzeigen
- Dateistatistiken

#### Chat
- RAG-Chat mit Wissensbasis
- Source-Filter (alle oder bestimmte Dokumente)
- Thinking-Level (low/medium/high)
- Feedback (Daumen hoch/runter)
- Token-Kostenanzeige
- **API:** `POST /api/chat`, `POST /api/feedback`

### 2.7 Agent Squad (`/agents`)
Multi-Agent-Chat-System:

**7 Agenten:**
| Agent | Rolle | Emoji | Farbe |
|-------|-------|-------|-------|
| Major Pain | Orchestrator & Teamleitung | 🪖 | Purple |
| Git Günther | Code & Projekte | 👨‍💻 | Blue |
| Doku Dieter | Dokumentation | 🤓 | Orange |
| Trainer Torsten | BC-Wissen | 🎓 | Rose |
| MCP Markus | BC-Connector | 🔌 | Yellow |
| Schätzer Sigi | Kalkulation | 🧮 | Green |
| Projekt Peter | Projektleitung | 📋 | Cyan |

**Features:**
- Resizable Sidebar mit Session-Liste (220-600px)
- Sessions erstellen, wechseln, löschen
- Agent-Buttons oben zum Umschalten des aktiven Agenten
- Markdown-Rendering mit Code-Highlighting
- Agent-Handover via "DELEGATE:agent_id" Muster
- LangGraph-Engine mit SQL-Checkpointer für State-Persistenz
- **API:** `POST /api/agents`, `GET/POST/DELETE /api/agents/sessions`

### 2.8 Dev Board (`/dev-board`)
Kanban-Board mit DevOps-Integration und KI-Automatisierung:

**6 Lanes:**
| Lane | Farbe | Bedeutung |
|------|-------|-----------|
| Inbox | Slate | Neue DevOps-Tickets |
| Analysis | Amber | KI prüft Vollständigkeit |
| Ready to Code | Emerald | Bereit für Entwicklung |
| In Progress | Cyan | Claude Code arbeitet |
| In Review | Purple | Consultant testet |
| Done | Green | Abgeschlossen |

**Features:**
- Drag&Drop von Karten zwischen Lanes
- Karten-Detail-Drawer mit 4 Tabs:
  1. **Details** – Work Item Info, Beschreibung, Zuweisungen
  2. **BC-Analyse** – KI-Analyseergebnisse mit Status-Indikatoren
  3. **Implementation Brief** – Code-Generierungsbrief
  4. **Automation** – Status und Logs
- **Sync** – Manuelle/automatische Synchronisierung mit Azure DevOps
- **Analyze** – KI-Analyse des Work Items (Claude), Bewertung der Umsetzungsbereitschaft
- **Automate** – Claude Code Automation:
  - Repo klonen, Branch erstellen
  - Code-Änderungen durch Claude Code
  - Pull Request erstellen
  - Reviewer zuweisen
  - Status-Polling alle 5 Sekunden
- **Board Config:**
  - Watched Projects
  - Project-to-Repo Mapping
  - Cron Automation (enable/interval)
  - Auto-Analyze Toggle
  - Auto-Start Toggle
  - Default Reviewer
- **API:** `/api/dev-board/cards`, `/cards/[id]/analyze`, `/cards/[id]/automate`, `/cards/[id]/move`, `/cards/[id]/status`, `/config`, `/sync`, `/cron/tick`

### 2.9 Settings (`/settings`)
5 Konfigurationsbereiche:

1. **Agent Behavior** – Default-Modell, Template-Repo, Context-Rules, Skills
2. **Azure AI Foundry** – Endpoint, API Key, Chat-Deployment, Embedding-Deployment, Reasoning Effort, Deep Analysis Model (alle LLM-Calls laufen ausschließlich über die im `solution-nexus-foundry-resource` deployten Modelle)
3. **Azure AI Search** – Endpoint, Admin Key, Index Name
4. **GitHub/DevOps Integration** – PAT, Enterprise URL
5. **Automation (n8n)** – Webhook URL, Auth Token

- Tooltips mit Hilfe-Links
- Show/Hide für Passwortfelder
- Datei-Upload für Textfelder (MD/TXT)
- **API:** `GET/POST /api/settings` (POST gibt 403 – nur env-basiert)

---

## 3. Browser-Testpläne für KI-Testing

Jeder Testplan ist so formuliert, dass eine KI (z.B. Playwright/Puppeteer-Agent) ihn im Browser ausführen kann.

### 3.1 Login & Auth

**Test: GitHub-Login**
1. Navigiere zu `/` (wird zu Login umgeleitet)
2. Klicke "Sign in with GitHub"
3. Authentifiziere mit GitHub-Credentials
4. Verifiziere: Landing Page wird angezeigt mit UserBadge (Name + Avatar)
5. Verifiziere: Tile-Grid ist sichtbar

**Test: Tile-Permissions**
1. Logge ein als User mit eingeschränkten Rechten
2. Navigiere zu `/`
3. Verifiziere: Nur berechtigte Tiles sind sichtbar
4. Versuche direkte Navigation zu einer gesperrten Route
5. Verifiziere: Zugriff wird verweigert oder umgeleitet

---

### 3.2 Workspace – Todos

**Test: Todo erstellen**
1. Navigiere zu `/workspace`
2. Verifiziere: Tab "Aufgaben" ist aktiv
3. Gib Titel ein: "Test-Todo von KI"
4. Wähle Fälligkeitsdatum: morgen
5. Wähle Sichtbarkeit: "Persönlich"
6. Klicke "Hinzufügen"
7. Verifiziere: Todo erscheint in der Liste

**Test: Todo abschließen**
1. Finde das Todo "Test-Todo von KI" in der Liste
2. Klicke die Checkbox
3. Verifiziere: Todo wird als erledigt markiert (durchgestrichen oder verschoben)

**Test: Todo löschen**
1. Finde das Todo "Test-Todo von KI"
2. Klicke das Löschen-Icon
3. Verifiziere: Todo verschwindet aus der Liste

---

### 3.3 Workspace – Notizen

**Test: Notiz erstellen und bearbeiten**
1. Navigiere zu `/workspace`
2. Klicke Tab "Notizen"
3. Klicke "Neue Notiz"
4. Gib Titel ein: "KI-Testnotiz"
5. Gib Inhalt ein: "Dies ist eine Testnotiz, erstellt durch KI-Testing."
6. Speichere
7. Verifiziere: Notiz erscheint in der Liste
8. Klicke auf die Notiz
9. Ändere den Inhalt
10. Speichere erneut
11. Verifiziere: Geänderter Inhalt wird angezeigt

**Test: Notiz löschen**
1. Finde "KI-Testnotiz"
2. Klicke Löschen
3. Verifiziere: Notiz verschwunden

---

### 3.4 Workspace – Projekte

**Test: Projekt anlegen**
1. Navigiere zu `/workspace` → Tab "Projekte"
2. Klicke "Neues Projekt"
3. Fülle aus: Name="KI-Testprojekt", Beschreibung="Test", Budget Stunden=100, Budget Betrag=15000
4. Speichere
5. Verifiziere: Projekt erscheint in der Liste mit korrekten Werten

**Test: Arbeitspaket erstellen**
1. Öffne "KI-Testprojekt"
2. Klicke "Neues Arbeitspaket"
3. Gib ein: Name="AP-001", Code="AP001", Abrechenbar=Ja
4. Speichere
5. Verifiziere: Arbeitspaket erscheint unter dem Projekt

**Test: Feature erstellen**
1. Unter dem Arbeitspaket "AP-001"
2. Klicke "Neues Feature"
3. Gib ein: Name="Test-Feature", Budget Stunden=20, Deadline=nächste Woche
4. Speichere
5. Verifiziere: Feature erscheint mit korrektem Budget

---

### 3.5 Workspace – Zeiterfassung

**Test: Timer starten und stoppen**
1. Navigiere zu `/workspace` → Tab "Zeiterfassung"
2. Wähle ein Arbeitspaket aus
3. Gib Beschreibung ein: "KI-Test Zeiterfassung"
4. Klicke "Start"
5. Warte 5 Sekunden
6. Klicke "Stop"
7. Verifiziere: Zeiteintrag erscheint mit Dauer > 0

**Test: Manuellen Eintrag erstellen**
1. Klicke "Manueller Eintrag"
2. Fülle aus: Beschreibung="Manueller Test", Dauer=60 Minuten, Arbeitspaket auswählen
3. Speichere
4. Verifiziere: Eintrag erscheint in der Liste

**Test: Excel-Export**
1. Klicke "Export" Button
2. Verifiziere: XLSX-Datei wird heruntergeladen
3. Verifiziere: Dateiname enthält Datumsbereich

---

### 3.6 Workspace – Dashboard

**Test: Dashboard laden**
1. Navigiere zu `/workspace` → Tab "Dashboard"
2. Verifiziere: Projektübersichten werden angezeigt
3. Verifiziere: Budget-Balken zeigen korrekte Auslastung
4. Verifiziere: Phasen-Aufschlüsselung ist sichtbar

---

### 3.7 Workspace – Team & Kapazität

**Test: Team-Mitglied verwalten (Admin)**
1. Navigiere zu `/workspace` → Tab "Team & Kapazität"
2. Verifiziere: Team-Liste wird geladen
3. Klicke "Neues Mitglied"
4. Gib ein: Name="Test User", E-Mail="test@example.com", Wochenstunden=40, Stundensatz=100
5. Speichere
6. Verifiziere: Mitglied erscheint in der Liste

---

### 3.8 AL-App Factory

**Test: Proposal-Workflow durchlaufen**
1. Navigiere zu `/chat`
2. Verifiziere: Chat-Interface wird geladen
3. Gib Projektitel ein: "Test BC App"
4. Sende Nachricht: "Ich brauche eine App zur Verwaltung von Kundenbesuchen mit einer Tabelle für Besuche und einer Karte zur Erfassung."
5. Verifiziere: KI antwortet mit Rückfragen (Consultant-Modus)
6. Antworte auf Rückfragen
7. Warte auf Proposal-Generierung
8. Verifiziere: ProposalViewer zeigt strukturiertes JSON (Tabellen, Seiten, etc.)
9. Optional: Klicke "Code generieren"
10. Verifiziere: Code-Generierung startet (Terminal-Output sichtbar)

**Test: Blueprint Editor**
1. Nach Proposal-Erstellung
2. Klicke "Blueprint bearbeiten"
3. Verifiziere: Blueprint-Editor öffnet sich
4. Ändere einen Feldnamen
5. Speichere
6. Verifiziere: Änderung ist im Proposal reflektiert

---

### 3.9 DevOps & Project

**Test: Work Items laden**
1. Navigiere zu `/devops`
2. Verifiziere: DevOps-Dashboard lädt
3. Wähle ein Quellprojekt aus dem Dropdown
4. Verifiziere: Work Items werden als Baum geladen
5. Verifiziere: Hierarchie (Epics → Features → User Stories) ist sichtbar

**Test: Work Items klonen**
1. Wähle Quellprojekt
2. Selektiere 2-3 Work Items per Checkbox
3. Wähle Zielprojekt
4. Klicke "Klonen"
5. Verifiziere: Erfolgsmeldung mit Anzahl der kopierten Items

**Test: Queries verwalten**
1. Wechsle zum Tab "Query-Verwaltung"
2. Wähle ein Projekt
3. Verifiziere: Queries werden geladen
4. Wähle 1-2 Queries aus
5. Klicke "Löschen"
6. Bestätige im Dialog
7. Verifiziere: Queries sind entfernt

---

### 3.10 Agent Factory

**Test: Workflow erstellen**
1. Navigiere zu `/factory`
2. Verifiziere: Workflow-Liste wird angezeigt
3. Klicke "Neuer Workflow"
4. Verifiziere: Editor öffnet sich mit leerem Canvas

**Test: Nodes hinzufügen und verbinden**
1. Im Editor: Ziehe einen "agent" Node aus der Palette auf den Canvas
2. Ziehe einen "action" Node auf den Canvas
3. Verbinde die Nodes durch Ziehen von Output zu Input Handle
4. Verifiziere: Edge wird gezeichnet

**Test: Node konfigurieren**
1. Single-Click auf einen Node
2. Verifiziere: Properties Panel rechts zeigt Node-Details
3. Double-Click auf den Node
4. Verifiziere: Node Editor Modal öffnet sich
5. Ändere den Node-Namen
6. Speichere
7. Verifiziere: Name ist aktualisiert auf dem Canvas

**Test: Node löschen**
1. Klicke auf einen Node
2. Drücke Backspace oder Delete
3. Verifiziere: Node und verbundene Edges verschwinden

---

### 3.11 Knowledge Base

**Test: Datei hochladen**
1. Navigiere zu `/knowledge`
2. Verifiziere: Upload-Tab ist aktiv
3. Wähle eine PDF-Datei aus
4. Wähle Ziel-Index (Standard oder neuen erstellen)
5. Klicke "Upload"
6. Verifiziere: Upload-Logs erscheinen in Echtzeit
7. Verifiziere: Erfolgsmeldung nach Abschluss
8. Verifiziere: Datei erscheint in der Dateiliste mit Dokumentanzahl

**Test: Datei löschen**
1. Finde die hochgeladene Datei in der Liste
2. Klicke Löschen-Icon
3. Bestätige im Dialog
4. Verifiziere: Datei verschwindet aus der Liste

**Test: RAG-Chat**
1. Wechsle zum Tab "Chat"
2. Sende eine Frage zum Inhalt der hochgeladenen Datei
3. Verifiziere: Antwort enthält relevante Informationen aus dem Dokument
4. Verifiziere: Source-Referenzen werden angezeigt
5. Klicke Daumen-hoch oder Daumen-runter
6. Verifiziere: Feedback wird akzeptiert

**Test: Source-Filter im Chat**
1. Im Chat-Tab: Wähle im Source-Filter-Dropdown ein spezifisches Dokument
2. Sende eine Frage
3. Verifiziere: Antwort basiert nur auf dem ausgewählten Dokument

---

### 3.12 Agent Squad

**Test: Session erstellen und chatten**
1. Navigiere zu `/agents`
2. Klicke "+ Neu" in der Sidebar
3. Verifiziere: Neue Session wird erstellt
4. Sende Nachricht: "Hallo Major Pain, erkläre mir die Agent-Architektur."
5. Verifiziere: Antwort kommt vom Orchestrator (Major Pain)
6. Verifiziere: Markdown wird korrekt gerendert

**Test: Agent wechseln**
1. In einer aktiven Session
2. Klicke auf "Git Günther" in der Agent-Leiste
3. Sende Nachricht: "Zeig mir ein Beispiel für eine AL Table Extension."
4. Verifiziere: Antwort kommt von Git Günther (Code-Fokus)

**Test: Session-Verwaltung**
1. Verifiziere: Sidebar zeigt alle Sessions
2. Klicke auf eine andere Session
3. Verifiziere: Chat-Verlauf der gewählten Session wird geladen
4. Klicke Löschen-Icon auf einer Session
5. Verifiziere: Session verschwindet aus der Liste

**Test: Sidebar Resize**
1. Greife die Sidebar-Grenze (rechter Rand)
2. Ziehe nach rechts
3. Verifiziere: Sidebar wird breiter (max 600px)
4. Ziehe nach links
5. Verifiziere: Sidebar wird schmaler (min 220px)

---

### 3.13 Dev Board

**Test: Board laden**
1. Navigiere zu `/dev-board`
2. Verifiziere: 6 Lanes werden angezeigt (Inbox bis Done)
3. Verifiziere: Bestehende Karten sind in den richtigen Lanes

**Test: DevOps Sync**
1. Klicke "Sync" Button
2. Verifiziere: Neue Work Items aus Azure DevOps erscheinen in der Inbox
3. Verifiziere: Bestehende Karten werden aktualisiert

**Test: Karte verschieben (Drag&Drop)**
1. Greife eine Karte in der Inbox
2. Ziehe sie in die Lane "Analysis"
3. Lasse los
4. Verifiziere: Karte ist jetzt in "Analysis"

**Test: KI-Analyse**
1. Klicke "Analyse" auf einer Karte in Inbox/Analysis
2. Verifiziere: Ladeanzeige erscheint
3. Warte auf Abschluss
4. Verifiziere: Karte zeigt Analyse-Badge
5. Öffne Card-Detail-Drawer → Tab "BC-Analyse"
6. Verifiziere: Analyseergebnisse werden angezeigt (Bewertung, fehlende Infos, Vorschläge)

**Test: Automation starten**
1. Finde eine Karte in "Ready to Code"
2. Klicke "Automate"
3. Verifiziere: Karte wandert nach "In Progress"
4. Verifiziere: Status-Badge zeigt "Running"
5. Öffne Card-Detail-Drawer → Tab "Automation"
6. Verifiziere: Logs werden in Echtzeit angezeigt (5s Polling)
7. Warte auf Abschluss
8. Verifiziere: PR-URL wird angezeigt
9. Verifiziere: Karte wandert nach "In Review"

**Test: Board konfigurieren**
1. Klicke Settings/Config Button
2. Verifiziere: Konfigurations-Dialog öffnet sich
3. Füge ein Watched Project hinzu
4. Konfiguriere Project-to-Repo Mapping (URL + lokaler Pfad)
5. Toggle Auto-Analyze
6. Speichere
7. Verifiziere: Konfiguration ist persistiert (Reload → gleiche Werte)

**Test: Karte löschen**
1. Klicke auf eine Karte
2. Im Detail-Drawer oder via Kontextmenü: Klicke Löschen
3. Verifiziere: Karte verschwindet vom Board

---

### 3.14 Settings

**Test: Settings laden und speichern**
1. Navigiere zu `/settings`
2. Verifiziere: Alle 6 Sektionen werden angezeigt
3. Verifiziere: Aktuelle Werte aus Environment-Variablen sind geladen
4. Ändere "Default AI Model" zu einem anderen Wert
5. Klicke "Speichern"
6. Verifiziere: Erfolgsmeldung oder 403-Fehler (da env-only)

**Test: Passwort-Toggle**
1. Finde ein Passwort-Feld (z.B. Azure OpenAI API Key)
2. Verifiziere: Wert ist maskiert (•••)
3. Klicke Show/Hide Toggle
4. Verifiziere: Wert wird im Klartext angezeigt
5. Klicke erneut
6. Verifiziere: Wert ist wieder maskiert

---

### 3.15 Admin: Benutzerverwaltung

**Test: User-Rollen verwalten**
1. Logge ein als Admin
2. Auf der Landing Page: Klicke "Benutzer verwalten"
3. Verifiziere: User-Liste wird angezeigt
4. Ändere die Rolle eines Users (z.B. employee → manager)
5. Verifiziere: Änderung wird gespeichert
6. Ändere Tile-Permissions für einen User
7. Verifiziere: Permissions werden aktualisiert

---

### 3.16 Übergreifende Tests

**Test: Navigation & Zurück-Button**
1. Von Landing Page: Klicke auf jede Kachel
2. Verifiziere: Korrekte Seite öffnet sich
3. Klicke Zurück-Button (falls vorhanden)
4. Verifiziere: Zurück zur Landing Page

**Test: Responsive Layout**
1. Ändere Browserfenster-Größe auf Tablet (768px)
2. Verifiziere: Layout passt sich an
3. Ändere auf Mobile (375px)
4. Verifiziere: Keine überlappenden Elemente

**Test: Error Handling**
1. Trenne Netzwerkverbindung
2. Versuche eine Aktion (z.B. Todo erstellen)
3. Verifiziere: Fehlermeldung wird angezeigt
4. Stelle Verbindung wieder her
5. Wiederhole Aktion
6. Verifiziere: Funktioniert wieder

---

## 4. Verbesserungsvorschläge

### Kritisch (Sicherheit & Stabilität)

1. **Settings POST gibt 403** – Die Settings-Seite hat ein Speichern-Button, aber `/api/settings` POST gibt immer 403 zurück. Entweder die Speicherfunktion implementieren (DB-basierte Settings) oder den Button entfernen.

2. **Hardcodierte User-ID "user-1"** – In `/api/agents/sessions` wird `userId` auf "user-1" defaulted. Sollte immer aus der Session kommen.

3. **Fehlende Fehlerbehandlung bei SSE-Streams** – Chat- und Upload-Endpoints streamen via SSE, aber es fehlt clientseitige Reconnect-Logik bei Verbindungsabbrüchen.

4. **RLS Bypass-Risiko** – Row-Level Security basiert auf Session-Context. Wenn der Context nicht gesetzt wird, könnten Daten anderer User sichtbar sein. Prüfen, ob alle Queries den Context korrekt setzen.

5. **Keine Rate-Limiting** – API-Routen haben kein Rate-Limiting. Der Quota-Manager trackt Token-Nutzung, aber es gibt keinen generellen API-Schutz gegen Abuse.

### Funktional (fehlende Features)

6. **Settings-Button auf der BC-Connector-Konfiguration (Agent Squad)** – Der Dialog für BC-API-Konfiguration ist im Agent Squad als "nicht implementiert" markiert.

7. **Agent Factory: Keine echte Workflow-Persistenz** – Die Workflow-Liste nutzt Mock-Daten (Major Pain - Support Bot, etc.). Die API zum Speichern existiert, aber die UI nutzt sie nicht konsequent.

8. **Agent Factory: Execute-Button fehlt** – Workflows können gestaltet, aber nicht direkt ausgeführt werden. `POST /api/factory/execute` existiert, aber es gibt keinen UI-Button dafür.

9. **Knowledge Base: Explore-Tab unterentwickelt** – Der Explore-Tab zeigt nur Dateilisten. Es fehlt die Möglichkeit, Dokumentinhalte direkt zu durchsuchen oder Chunks anzuzeigen.

10. **Dev Board: Kein Undo für Drag&Drop** – Versehentliches Verschieben einer Karte kann nicht rückgängig gemacht werden.

11. **Keine Offline-Funktionalität** – Die App funktioniert komplett nur online. Offline-Caching für Workspace-Daten (Todos, Notizen) wäre sinnvoll.

12. **Kein Dark/Light Theme Toggle** – Die App nutzt ein dunkles Theme, aber es gibt keinen Umschalter.

### UX & Design

13. **Inkonsistente Sprache** – Mischung aus Deutsch (UI-Labels: "Aufgaben", "Notizen") und Englisch (Code, API-Responses, Agent-Prompts). Sollte durchgängig einheitlich sein.

14. **Fehlende Loading-States** – Einige Daten-Ladeprozesse zeigen keinen Spinner oder Skeleton-Loader (z.B. Dashboard, Projektliste).

15. **Fehlende leere Zustände (Empty States)** – Wenn keine Daten vorhanden sind (keine Todos, keine Projekte), fehlen informative Platzhalter mit Handlungsaufforderung.

16. **Agent Squad: Kein Typing-Indicator** – Während die KI antwortet, gibt es keinen visuellen Hinweis (Tipp-Animation), dass eine Antwort generiert wird.

17. **Dev Board: Kartenvorschau zu kompakt** – Die Karten zeigen wenig Kontext. Priorität, Arbeitspaket-Info und geschätzte Stunden wären hilfreich.

18. **Workspace: Kein Drag&Drop für Todos** – Priorisierung von Todos durch Drag&Drop wäre intuitiver als rein chronologische Sortierung.

19. **Settings: Kein Validierungsfeedback** – Wenn ungültige URLs oder Keys eingegeben werden, gibt es keine Validierung oder Testmöglichkeit.

20. **Landing Page: Tile-Beschreibungen abgeschnitten** – Auf kleineren Bildschirmen können die Tile-Beschreibungen abgeschnitten werden.

### Performance & Architektur

21. **Dev Board Polling (5s)** – Während der Automation pollt der Client alle 5 Sekunden. WebSockets oder Server-Sent Events wären effizienter.

22. **Kein Caching für DevOps-API-Calls** – Jeder Aufruf von `/api/devops/projects` oder `/api/devops/workitems` geht direkt an Azure DevOps. Ein Cache-Layer (Redis oder In-Memory) würde Latenz reduzieren.

23. **Workspace Client ist sehr groß** – `workspace-client.ts` enthält ~13K+ Zeilen. Sollte in einzelne Domain-Clients aufgeteilt werden (todo-client, project-client, etc.).

24. **Keine Tests** – Es gibt keine Unit-Tests, Integrationstests oder E2E-Tests. Mindestens für API-Routen und kritische Business-Logik sollten Tests existieren.

25. **Keine CI/CD-Pipeline für die App selbst** – GitHub Workflows fehlen für Build/Test/Deploy der Nexus-App.

26. **Bundle-Size nicht optimiert** – `react-flow`, `exceljs`, `mssql` etc. werden alle client-seitig geladen. Code-Splitting und dynamische Imports könnten die initiale Ladezeit verbessern.

### Datenqualität & Konsistenz

27. **Fehlende Daten-Validierung** – API-Routen validieren Eingabedaten inkonsistent. Zod-Schemas für alle Endpoints wären sinnvoll.

28. **Keine Audit-Logs** – Änderungen an Projekten, User-Rollen, Board-Konfigurationen werden nicht protokolliert.

29. **Kein Soft-Delete** – Gelöschte Todos, Notizen, Projekte werden sofort aus der DB entfernt. Soft-Delete mit Recovery-Option wäre sicherer.

30. **DevOps-Sync ohne Conflict Resolution** – Wenn ein Work Item sowohl in DevOps als auch im Board geändert wird, gibt es keine Conflict-Resolution-Strategie.

### Agent-System

31. **Agenten nutzen nicht alle definierten Tools** – Der Tool-Registry hat `search_codebase`, `retrieve_al_object`, `github_create_repo`, `devops_workitems`, aber die Agenten nutzen diese Tools nicht aktiv über Function Calling.

32. **Kein Agent-Performance-Monitoring** – `agent-metrics.ts` existiert, wird aber nicht in der UI angezeigt. Ein Dashboard für Agent-Antwortzeiten und Erfolgsquoten wäre nützlich.

33. **Trainer Torsten, MCP Markus, Projekt Peter** – Diese Agenten haben Definitionen in der UI, aber keine spezialisierten Backend-Implementierungen. Sie fallen alle auf den generischen LangGraph-Dispatcher zurück.

34. **Kein Feedback-Loop für Agenten** – Das Feedback-System (Daumen hoch/runter) sammelt Daten, aber es gibt keinen Learning-Loop, der die Agenten verbessert.

### Sonstiges

35. **Debug-Endpoint öffentlich erreichbar** – `/api/debug/env-check` zeigt API-Key-Previews. Sollte nur für Admins zugänglich sein.

36. **N8N-Integration ungenutzt** – Webhook-URL und Auth-Token sind konfigurierbar, aber es gibt keine aktive Nutzung in der App.

37. **Copilot-Actions rudimentär** – `/api/copilot/actions` hat nur 2 Actions (create_bc_app, get_project_status) und scheint nicht vollständig integriert.

38. **Automator (Self-Healing Pipeline)** – `/api/factory/automator` existiert für Build-Fix-Cycles, wird aber nicht in der UI angestoßen.

39. **Keine Benachrichtigungen** – Es fehlt ein Notification-System (In-App oder E-Mail) für abgeschlossene Automationen, fehlgeschlagene Builds, etc.

40. **Keine Suchfunktion** – Es gibt keine globale Suche über alle Module (Projekte, Todos, Knowledge Base, Agenten-Sessions).
