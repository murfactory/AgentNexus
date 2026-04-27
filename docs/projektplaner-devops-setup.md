# Projektplaner — Azure DevOps Custom Work Item Types Setup

Diese Anleitung wird einmal pro ADO-Organization bzw. Process Template
ausgeführt. Vorbedingung: Admin-Zugriff auf die ADO Organization (Permissions
auf "Edit process" benötigt).

Ohne diese Setup-Schritte zeigen die Decisions/Risks-Tabs in jedem
Projektplaner-Detail "Im verknüpften Azure-DevOps-Projekt existiert kein
Work Item Type 'Decision'" / "...Risk".

## 1. Inherited Process anlegen

In Azure DevOps:
1. Organization Settings → Process
2. Auf einen System-Process klicken (z.B. "Agile") → "Create inherited process"
3. Name z.B. `RSM Projektplaner`

## 2. Work Item Type "Decision"

Im neu erstellten Process:
1. Tab "Work item types" → "+ Work item type"
2. Name: `Decision` (genau so geschrieben)
3. Icon: Lightbulb / Color: Blau (Empfehlung)

### States für Decision

Im Tab "States" des Decision-Type:
- States, die existieren, anpassen und ggf. löschen, bis genau diese vier vorhanden sind:

| Wert (Name) | State Category |
|-------------|----------------|
| `Proposed`  | Proposed       |
| `Approved`  | Resolved       |
| `Rejected`  | Removed        |
| `Superseded`| Removed        |

State Category ist ein Pflichtfeld beim Anlegen.

### Custom Field für Decision

Im Tab "Layout" → "+ New field" → "Use an existing field" oder "Create new":
- Name: `Decision Date`
- Reference Name: `Custom.DecisionDate` (wird automatisch generiert; falls anders: in `wit-config.ts` anpassen)
- Type: **Date/Time** (Date-only)
- Pflichtfeld: nein (oder optional als Business Rule "required when state = Approved")
- Auf das Layout ziehen, irgendwo im "Details"-Bereich

## 3. Work Item Type "Risk"

Schritte 1–2 wie für Decision, mit:
- Name: `Risk`
- Icon: Alert / Color: Orange (Empfehlung)

### States für Risk

| Wert (Name)   | State Category |
|---------------|----------------|
| `Open`        | Proposed       |
| `Mitigating`  | In Progress    |
| `Accepted`    | Resolved       |
| `Transferred` | Resolved       |
| `Closed`      | Completed      |

### Custom Fields für Risk

- `Probability`, Reference Name `Custom.Probability`, Type **Picklist (String)**, Werte: `Low` / `Medium` / `High`, Pflicht
- `Impact`, Reference Name `Custom.Impact`, Type **Picklist (String)**, Werte: `Low` / `Medium` / `High`, Pflicht
- `Identified Date`, Reference Name `Custom.IdentifiedDate`, Type **Date/Time** (Date-only), Pflicht
- `Mitigation Plan`, Reference Name `Custom.MitigationPlan`, Type **HTML (Rich Text)**, optional

Auf das Layout ziehen.

## 4. Process auf Projekte anwenden

Für jedes Azure-DevOps-Projekt, das mit einem Nexus-Projektplaner verknüpft
werden soll:
1. Project Settings → Overview → Process → "Change process"
2. Den neu erstellten Inherited Process (z.B. `RSM Projektplaner`) auswählen
3. Bestätigen

Existierende Items bleiben dabei erhalten; neue Item-Types werden verfügbar.

## 5. Verknüpfung in Nexus

Im Projektplaner-Detail:
1. Settings (Zahnrad-Icon) öffnen
2. `DevOps Project Name` setzen (exakter Project-Name aus ADO, case-sensitive)
3. Optional: `DevOps Area Path` setzen (z.B. `<ProjectName>\Web` für sub-area-filter; leer = alle Items im Projekt)
4. Speichern

## 6. Verifikation

1. In Azure DevOps eine Test-Decision anlegen:
   - Type `Decision`, Title z.B. "Test-Decision Setup"
   - State `Approved`, Decision Date heute
2. Ins Nexus-Projektplaner-Detail wechseln → Logs-Tab
3. Decision-Tabelle zeigt die Test-Decision als Zeile
4. Klick auf Zeile → Drawer öffnet → "In Azure DevOps öffnen" funktioniert
5. Für Risks analog: Test-Risk mit P=Medium, I=High anlegen → P×I-Chip "M×H (6)" erscheint rot

## 7. Reference-Name-Abweichungen

Falls die Reference Names im RSM-Tenant nicht mit dem `Custom.*`-Schema
generiert werden (manche ADO-Tenants nutzen einen Org-Namespace),
folgende Datei anpassen:

```
features/projektplaner/lib/devops/wit-config.ts
```

Dann redeployen.
