# Kunden-Hub V1 — Verifikations-Guide

> Für den User zum manuellen Durchtesten der Feature vor PR-Merge. Feature-Branch: `feature/kunden-hub`, Worktree: `.worktrees/kunden-hub/`.

## 1. Voraussetzungen

### 1.1 DB-Migrationen ausführen

**Zwei** Migrations-Dateien, in Reihenfolge:
1. `shared/lib/db/migrations/015_customers.sql` — legt `Customers`-Tabelle an
2. `shared/lib/db/migrations/017_customer_notes_column.sql` — fügt `notes_markdown`-Spalte hinzu (für Notiz-Persistenz über Reload hinweg)

Gegen die Ziel-DB (lokal `nexus-prod`, Staging `nexus-staging`) ausführen — Azure Data Studio, SSMS oder `sqlcmd`. Beide sind idempotent.

> Migration 016 ist kein SQL, sondern eine Azure-Search-Schema-Extension (`indexed_at`), die automatisch beim ersten Chunk-Upload greift — nichts manuell zu tun.

```bash
# Beispiel sqlcmd (Passwort aus .env.local):
sqlcmd -S <server> -U <user> -P <pwd> -d nexus-staging -i shared/lib/db/migrations/015_customers.sql
```

Erwarte: `Created table Customers` oder `Table Customers already exists — skipped`.

### 1.2 Environment-Variablen

Die `profile-generator.ts` nutzt eine Anthropic-kompatible API (optional via Z.ai-Proxy). Mindestens eine der Env-Vars muss gesetzt sein:

- `ANTHROPIC_AUTH_TOKEN` oder `ANTHROPIC_API_KEY` (Priorität in der Reihenfolge)
- Optional `ANTHROPIC_BASE_URL` (Z.ai-Proxy) — Default `https://api.anthropic.com`
- Optional `ANTHROPIC_MODEL` — Default `claude-3-5-sonnet-20241022`

Azure-Search + Azure-OpenAI-Vars müssen wie bisher gesetzt sein (kein neues Setup).

### 1.3 Dev-Server starten

```bash
cd .worktrees/kunden-hub
npm run dev
```

URL: `http://localhost:3000`

## 2. Smoke-Test Checklist

Am besten in dieser Reihenfolge durchlaufen:

### 2.1 Kunden-Übersicht

- [ ] `http://localhost:3000/de/knowledge/customers` lädt ohne Fehler
- [ ] Wenn `DevBoardConfig.project_repo_map` schon `knowledgeIndex`-Einträge hat: diese Kunden sollten automatisch im Grid auftauchen (Auto-Migration läuft beim ersten GET)
- [ ] Suche filtert die Liste client-seitig
- [ ] Button "Neuer Kunde" öffnet Dialog

### 2.2 Neuer Kunde anlegen

- [ ] Dialog ausfüllen: Name `Test GmbH`, Slug/Primary-Index leer lassen (werden abgeleitet), BC-Version `24.3`, Farbe beliebig
- [ ] Speichern → Eintrag erscheint in der Liste
- [ ] Klick auf Karte führt zu `http://localhost:3000/de/knowledge/customer/test-gmbh`

### 2.3 Hub-Seite (leer)

- [ ] Seite lädt ohne Crash
- [ ] Header zeigt Namen + Farbakzent + BC-Badge
- [ ] Profil-Card zeigt CTA "Noch kein Profil · Jetzt generieren" (weil Index leer)
- [ ] Quellen-Liste: "Noch keine Quellen"
- [ ] Notizen-Editor ist leer, "Speichern" disabled bei leerer Eingabe

### 2.4 Quellen befüllen

- [ ] Zur bestehenden `/de/knowledge` Seite (Upload-Tab) gehen
- [ ] Als `targetIndex` den `primary_index` des Test-Kunden wählen (oder Freitext `customer-test-gmbh`)
- [ ] Eine kleine AL-Datei oder README hochladen (<1MB)
- [ ] Back to `/de/knowledge/customer/test-gmbh` — "Neu laden"
- [ ] Quellen-Liste zeigt die Datei mit grüner Freshness-Ampel (weil `indexed_at` beim Upload gesetzt wird)

### 2.5 Profil generieren

- [ ] Button "Profil generieren" klicken
- [ ] Nach 5-15s zeigt Profil: Überblick / BC Setup / Integrationen / Besonderheiten / Mermaid-Diagramm (wenn Material reicht)
- [ ] Wenn Mermaid-Syntax kaputt: Fehler-Box mit "Raw-Text anzeigen"-Option

### 2.6 Notizen

- [ ] `"Ansprechpartner Max Muster, Branche: Tierfutter"` eintragen
- [ ] Speichern → Meldung "Gespeichert: X Chunks neu, Y alte entfernt"
- [ ] Notiz wird in Azure Search als `metadata_type=customer-notes` abgelegt

### 2.7 Chat

- [ ] Chat-Block unten: "Frag mich über Test GmbH" (2/3-Breite, linke Spalte)
- [ ] Frage `"In welcher Branche ist der Kunde?"` → Antwort zitiert die Notiz als Quelle mit Label "Kunden-Index"
- [ ] Quellen-Liste unter der Antwort zeigt `[internal-notes]` mit Badge
- [ ] Bei BC-bezogenen Fragen: Antwort zieht auch aus dem `nexus-patterns-global`-Index → Badge "Global Patterns"

### 2.8 Edit-Dialog

- [ ] Einstellungen-Button öffnet Dialog
- [ ] Farbe ändern, BC-Version ändern → Speichern
- [ ] Header aktualisiert sich sofort (Farbakzent + Badge)
- [ ] `slug` und `primary_index` sind read-only (nicht sichtbar im Edit-Modus)

### 2.9 Dev-Board-Integration

- [ ] `/de/dev-board` → Config-Dialog öffnen
- [ ] Für ein Projekt im `project_repo_map`: `knowledgeIndex`-Feld zeigt jetzt Dropdown mit Kunden statt nur Freitext
- [ ] Auswahl "Test GmbH (customer-test-gmbh)" → Config speichert
- [ ] Eine Card im Board öffnen (Drawer) — wenn ihr Projekt mit einem Customer verknüpft ist, sollte oben ein Link "→ Kunden-Hub" sichtbar sein

### 2.10 Fehlerfälle

- [ ] Nicht-existierender Slug: `/de/knowledge/customer/does-not-exist` → Fehler-UI "Kunde nicht gefunden" (kein Crash)
- [ ] Kunde mit leerem Index: Profil-CTA zeigt "nicht genug Material"
- [ ] API GET `/api/knowledge-base/customers` ohne Auth → 401

## 3. Bekannte Scope-Grenzen (V1 — NICHT testen)

Diese Sachen sind bewusst NICHT implementiert (siehe Spec Abschnitt 2):
- Universal Dropzone für PDF/Office/Audio/Video (nächstes Feature)
- "Zu Knowledge"-Button im Dev Board bei Ticket-Close
- Schreiben in den Global-Patterns-Index (nur Lesen in V1)
- Meeting-Transkripte / SharePoint-Webhooks / Teams-Bot / Outlook-Add-In
- Multi-User-Permissions pro Kunde (alle authentifizierten User sehen alle Kunden)
- Notizen-Versioning (letzte überschreibt)
- Automatischer Azure-Search-Index-Cleanup bei Kunden-DELETE (Admin-Cleanup manuell)
- Ansprechpartner / Logo-Upload / Kundennummer als Felder

## 4. Bekannte Einschränkungen

- **Freshness-Ampel für bestehende Chunks ist "grau":** Chunks die vor diesem Feature indexiert wurden haben kein `indexed_at`. Alle neuen Uploads ab jetzt haben es. Backfill wäre aufwändig (Re-Index aller Docs) und bewusst nicht in V1.
- ~~Notizen-Editor lädt alte Notizen nicht zurück~~ — **behoben:** Notizen werden jetzt in `Customers.notes_markdown` gespeichert und beim Öffnen der Hub-Seite automatisch ins Textarea zurückgeladen.
- **Fremdcommit `455df90` (docxtemplater/pizzip)** liegt mitten in der Commit-Reihe. Gehört zum doc-generator-Feature einer parallelen Session, nicht zum Kunden-Hub. Bei PR-Erstellung kommentieren — nicht mit revert entfernen (dann geht die andere Session-Arbeit verloren).

## 5. Bei Problemen

- **Migration läuft durch, aber GET `/customers` wirft 500:** DB-Connection prüfen (`getPool()`), `Customers`-Tabelle existiert?
- **Profil-Generation liefert immer `parse_error`:** `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` gesetzt? Base-URL erreichbar? Model-Name korrekt?
- **Mermaid rendert nicht:** Claude-Output in DevTools → Network → GET `/customers/[slug]` Response → `profile.mermaid`-Feld ansehen. Dann prüfen ob das gültiges Mermaid ist.
- **Chat liefert keine Sources:** Response-Header `X-Sources` im DevTools-Network-Tab ansehen (base64 JSON).

## 6. Nach erfolgreichem Test

```bash
cd .worktrees/kunden-hub
git push -u origin feature/kunden-hub
# Dann PR erstellen via gh CLI oder Web-UI
```
