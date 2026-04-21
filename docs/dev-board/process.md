# Kanban-Board Prozessdefinition

Dieses Dokument beschreibt den standardisierten Ablauf (Workflow) und die Status-Zuordnungen für das Dev-Board. Es dient als Leitfaden, wie Aufgaben (Tickets) von der initialen Idee über die KI-gestützte Entwicklung bis zum erfolgreichen Deployment durch das Board geführt werden.

## 1. Board-Struktur und Status-Mapping

Das Board ist in Hauptphasen (Kategorien) unterteilt, welche die Spalten auf dem Board repräsentieren. Innerhalb dieser Spalten gibt es spezifische Statuswerte.

Systemlandschaften: DEV (Development), TEST (Internes Testing), UAT (User Acceptance Test), PROD (Live-System).

| Hauptphase | DevOps-Statuswerte | Beschreibung |
|---|---|---|
| Proposed (Planung) | Design, Analysis, Pending approval, Approved by Customer, Not approved | Konzeption, Analyse, Freigabe |
| In Progress (Entwicklung) | Coding, Code Review, Optimizing | KI-Umsetzung, Review, Fehleranalyse |
| Resolved (Test & Release) | Consultant Test, Failed Consultant, Ready for Customer Test, Customer Test, Failed Customer, Ready to Go Live, Live Deployment Done | Interne/externe QA, Deployment-Vorbereitung |
| Completed | Closed | Vollständig auf PROD umgesetzt und abgenommen |
| Removed | Out of Scope | Aufgabe wird nicht weiterverfolgt |

### Lane-Zuordnung im Board

| Lane | DevOps-State(s) | Hinweis |
|---|---|---|
| Design | Design, Not approved | Not approved → Loopback zur Überarbeitung/Out-of-Scope |
| Analyse | Analysis | |
| Approval | Pending approval, Approved by Customer | Approved ist transient (Automation triggert Coding) |
| Coding | Coding | |
| Code Review | Code Review | |
| Optimizing | Optimizing | |
| Berater Test | Consultant Test | |
| Failed Consultant | Failed Consultant | Eigene Lane, damit interne Regressionen sichtbar sind |
| Kunden Test | Customer Test, Ready for Customer Test | Ready-for ist transient (Automation deployt auf UAT) |
| Failed Customer | Failed Customer | Eigene Lane, damit Kundenregressionen sichtbar sind |
| Go Live | Ready to Go Live, Live Deployment Done | Done ist transient |
| Done | Closed, Out of Scope | Beide terminal |

## 2. Ticket-Lebenszyklus

### Phase 1: Initiierung & Freigabe

1. Berater legt Workitem vom Typ "Development" an. Pflichtrollen: verantwortlicher Berater, Programmierer, Kunde.
2. Berater setzt Status auf **Analysis** (oder **Design** zur Konzeption).
3. **KI-Analyse (DevBoard Automatisierung):** Im Status Analysis prüft die KI die Beschreibung und vergibt einen Klarheits-Score 1–100.
   - Score < 95 → Berater muss nachschärfen
   - Score ≥ 95 → Status wechselt automatisch auf **Pending approval**, Ticket wird dem Kunden zugewiesen
4. **Pending approval:** Ticket wartet auf Freigabe.
   - Ablehnung → **Not approved** → anschließend **Out of Scope**
   - Freigabe → **Approved by Customer**

### Phase 2: Umsetzung (KI-gestützt in DEV)

5. Bei **Approved by Customer** übernimmt das DevBoard: prüft Entwickler-Zuweisung und setzt Status auf **Coding**.
6. Claude Code programmiert in DEV in eigenem Branch. Automatisierte Tests werden zwingend parallel erstellt.
7. **Code Review Loop:** Claude Code setzt auf **Code Review**. Dedizierter Code-Review-Agent prüft Quellcode und Tests.
   - Mängel → zurück auf **Coding**, Nachbesserung
   - Freigabe → Claude Code erstellt PR zur TEST-Umgebung
8. **PR triggert CI/CD-Pipeline.** Tests laufen automatisiert. Bei Erfolg: Deployment auf TEST, Status → **Consultant Test**.

### Phase 3: Qualitätssicherung (TEST & UAT)

9. **Consultant Test:** Berater prüft auf TEST.
   - Fehler → **Failed Consultant** → KI übernimmt und setzt **Optimizing** zur Fehleranalyse im Dialog
   - Nach Analyse → **Coding** (selber Branch), Korrektur, voller Review-Loop erneut, dann wieder **Consultant Test**
10. Bei Erfolg setzt Berater manuell **Ready for Customer Test**.
11. **DevBoard-Automation:** Pipeline deployt auf UAT → Status wechselt auf **Customer Test**, Kunde wird getaggt. DevBoard schreibt automatisch eine strukturierte Test-Checkliste in die Diskussion.
12. **Customer Test:** Kunde testet in UAT.
    - Fehler → **Failed Customer** → Optimizing → zurück in den Entwicklungszyklus
    - Erfolg → **Ready to Go Live**

### Phase 4: Deployment & Abschluss (PROD)

13. **Ready to Go Live:** Pipeline deployt auf PROD → Status wechselt auf **Live Deployment Done**.
14. **Closed:** Kunde bestätigt den reibungslosen Live-Betrieb manuell. Prozess abgeschlossen.

## 3. Regeln & Best Practices

- **Zwingende Rollenzuweisung:** Kein Ticket darf ohne Berater, Programmierer und Kunde gestartet werden.
- **Testpflicht:** Jede funktionale Anpassung muss von automatisierten Tests begleitet sein. Review-Agent und Pipeline lehnen ohne Tests ab.
- **Autonome Agenten-Schleife:** Zwischen Coding und Code Review greift niemand manuell ein — die KI-Agenten lösen Abhängigkeiten autark.
- **Dialog-Pflicht bei Fehlern:** Bei Failed Consultant / Failed Customer darf die KI nicht direkt Code anpassen. Zwingender **Optimizing**-Dialog zum vollen Verständnis des Fehlers vor Branch-Weiterarbeit.
- **Automatisierter UAT-Übergang:** Wechsel TEST → UAT ausschließlich über DevBoard (Status Ready for Customer Test). Garantiert Benachrichtigung und Testanweisungen für den Kunden.
- **Kundenverantwortung beim Abschluss:** Nur der Kunde setzt Closed.
- **Umgebungs-Trennung:** DEV (KI), TEST (Berater), UAT (Kunde), PROD (Live) — ungetesteter Code erreicht nie Endnutzer.

## 4. Code-Referenzen

| Was | Datei |
|---|---|
| Lane-Definition (UI) | [`features/dev-board/components/kanban-board.tsx`](../../features/dev-board/components/kanban-board.tsx) — `LANES` |
| Lane-Labels im Detail-Drawer | [`features/dev-board/components/card-detail-drawer.tsx`](../../features/dev-board/components/card-detail-drawer.tsx) — `LANE_LABELS` |
| DevOps-State → Lane (Sync-Richtung) | [`app/api/dev-board/sync/route.ts`](../../app/api/dev-board/sync/route.ts) — `devopsStateToLane` |
| DevOps-State → Lane (Cron-Tick) | [`app/api/dev-board/cron/tick/route.ts`](../../app/api/dev-board/cron/tick/route.ts) — `devopsStateToLane` |
| Lane → DevOps-State (Drag & Drop) | [`app/api/dev-board/cards/[id]/move/route.ts`](../../app/api/dev-board/cards/%5Bid%5D/move/route.ts) — `LANE_TO_DEVOPS_STATE` |
| BoardLane-Typ | [`shared/lib/db/dev-board-client.ts`](../../shared/lib/db/dev-board-client.ts) — `type BoardLane` |
