# Projektplaner — Azure Blob Storage Setup

Diese Anleitung wird einmalig pro Umgebung (Staging + Prod) ausgeführt.
Vorbedingung: Migration `032_status_snapshots.sql` ist auf der Ziel-DB
gelaufen. Ohne Storage Account funktioniert Save weiterhin (Snapshot landet
in der DB), aber das PPT bleibt mit `ppt_blob_status='failed'` und der
Retry-Button bleibt rot.

## 1. Storage Account anlegen

Empfohlene Namen (analog zu App-Service `rsm-nxs-{env}-…`):

| Umgebung | Storage Account Name (empfohlen) | Resource Group |
|----------|----------------------------------|---------------|
| Staging  | `rsmnxsstgstg`                   | rg-rsm-nexus  |
| Prod     | `rsmnxsstgprd`                   | rg-rsm-nexus  |

Storage Account muss in **derselben Region** wie der App Service sitzen.

Per Azure-Portal → "Storage Account" → "Create":
- Performance: Standard
- Redundancy: LRS (für Prod ZRS oder GRS optional)
- Access tier: Hot
- Network: Public access OK (Zugriff geht ausschließlich per Managed Identity + RBAC, kein anonymer Lesezugriff)
- Containers: keine vorab anlegen — die App legt `weekly-status-reports` automatisch beim ersten Upload an

## 2. Managed Identity zuweisen

Auf dem App Service `rsm-nxs-{env}-…`:
- Settings → Identity → System assigned → Status: **On** (sollte bereits aktiv sein, da SQL-Auth darauf basiert)
- Object ID notieren

Auf dem Storage Account:
- Access Control (IAM) → Add role assignment
- Role: **Storage Blob Data Contributor**
- Assign access to: Managed Identity → System-assigned → App Service `rsm-nxs-{env}-…`
- Save

## 3. App Service Konfiguration

Settings → Environment Variables → Application settings:

```
AZURE_STORAGE_ACCOUNT_NAME = rsmnxsstgprd
```

(Wert anpassen je nach Umgebung.) Save → App Service restartet automatisch.

## 4. Verifikation

1. Im Projektplaner einen Test-Save durchführen
2. In der DB:

   ```sql
   SELECT TOP 5 id, project_id, ppt_blob_status, ppt_blob_path, ppt_render_error
   FROM ProjectStatusSnapshots
   ORDER BY id DESC;
   ```

3. Erwartet: aktuelle Zeile hat `ppt_blob_status='stored'` und `ppt_blob_path='weekly-status/<id>/<snap-id>.pptx'`
4. In der UI: Status-Tab → Mini-Tabelle → Zelle anklicken → Drawer öffnet → "PPT herunterladen" funktioniert (5-Min SAS-URL)

## 5. Troubleshooting

| Symptom | Ursache | Fix |
|---------|---------|-----|
| `ppt_blob_status='failed'`, Error: `AZURE_STORAGE_ACCOUNT_NAME not set` | App-Setting fehlt oder App nicht restartet | Setting + Restart prüfen |
| Error: `AuthorizationPermissionMismatch` | RBAC-Rolle nicht zugewiesen | Schritt 2 wiederholen, ggf. 5 Min warten |
| Error: Container nicht erstellbar | Public network access blockiert | Storage Account → Networking → "Allow access from all networks" temporär aktivieren |
