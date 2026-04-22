# SharePoint-Connector — Einrichtung

Der SharePoint-Connector im Kundenhub (und in geteilten Wissenshubs) synchronisiert Dokumente aus einer SharePoint-Site via Microsoft Graph **App-Only** mit **`Sites.Selected`** — also keine breite `Sites.Read.All`, sondern pro Site explizit vergebener Zugriff.

## 1. Azure-AD-App anlegen

Einmalig:

1. [Azure Portal → Entra ID → App registrations → New registration](https://portal.azure.com/#view/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade/~/RegisteredApps).
2. Name z. B. `RSM Nexus — SharePoint Sync`. Account types: *Single tenant*.
3. Unter **Certificates & secrets → Client secrets → New client secret** einen Secret anlegen. Wert kopieren (wird nur einmal angezeigt).
4. Unter **API permissions → Add a permission → Microsoft Graph → Application permissions**: `Sites.Selected`. Anschließend **Grant admin consent**.
5. App-Service-Settings der Nexus-App erweitern:

   ```
   SHAREPOINT_TENANT_ID     = <Directory (tenant) ID>
   SHAREPOINT_CLIENT_ID     = <Application (client) ID>
   SHAREPOINT_CLIENT_SECRET = <der gerade erzeugte Secret-Wert>
   ```

`SHAREPOINT_TENANT_ID` darf weggelassen werden, wenn er identisch zu `AUTH_MICROSOFT_ENTRA_ID_TENANT_ID` ist — der Connector fällt automatisch darauf zurück.

## 2. Zugriff pro SharePoint-Site freischalten

`Sites.Selected` gibt der App **keinen** Zugriff, bevor ein Admin ihn pro Site explizit erteilt. Die bequemste Methode ist Graph Explorer oder eine kurze PowerShell-Zeile:

```powershell
# Graph Powershell (einmal installieren: Install-Module Microsoft.Graph -Scope CurrentUser)
Connect-MgGraph -Scopes "Sites.FullControl.All"

$siteId = (Invoke-MgGraphRequest -Method GET -Uri "https://graph.microsoft.com/v1.0/sites/contoso.sharepoint.com:/sites/kundenname").id

$body = @{
    roles = @("read")   # oder "write", falls der Connector später auch schreiben soll
    grantedToIdentities = @(@{
        application = @{
            id = "<SHAREPOINT_CLIENT_ID>"
            displayName = "RSM Nexus — SharePoint Sync"
        }
    })
} | ConvertTo-Json -Depth 5

Invoke-MgGraphRequest -Method POST -Uri "https://graph.microsoft.com/v1.0/sites/$siteId/permissions" -Body $body -ContentType "application/json"
```

Für jeden neuen Kunden, dessen SharePoint-Site eingebunden werden soll, diesen Schritt einmal ausführen.

## 3. Integration im Kundenhub anlegen

1. Im Kundenhub auf die Detailseite des Kunden oder des geteilten Hubs gehen.
2. Im Abschnitt *Integrationen* → **+ Integration hinzufügen** → Typ `SharePoint`.
3. **Quell-Referenz**: die volle Site-URL, z. B. `https://contoso.sharepoint.com/sites/kundenname`.
4. Sync-Intervall wählen (Default 60 min). Haken bei *aktiv*.

Der Cron-Job (GitHub-Actions alle 15 min) wird beim nächsten Lauf den Connector triggern. Alternativ manuell über **Jetzt syncen**.

## Was der Connector macht

- **Erster Lauf**: Site- und Default-Drive-ID werden aus der URL resolved, ein voller `root/delta`-Scan läuft, jede ingestierbare Datei durch die Ingestion-Pipeline (PDF, DOCX, XLSX, Bilder via Azure AI Document Intelligence, Text/Markdown) — identisch zum manuellen Upload.
- **Folge-Läufe**: Der Graph-`deltaLink` wird in `content_hash` der `CustomerSources`-Zeile gespeichert. Jeder Lauf ruft diesen Link auf → Graph antwortet nur mit *neuen, geänderten, gelöschten* Items seit dem letzten Sync.
- **Löschungen**: `delta` liefert gelöschte Items mit `deleted.state` — der Connector entfernt alle Chunks, deren `metadata_source` mit dem Dateinamen übereinstimmt.
- **Fehlerisolierung**: Eine Datei, die nicht geparst werden kann, landet im `warnings`-Array der Sync-Response. Der Rest läuft weiter durch.

## Fehlerbilder

- `SharePoint Graph credentials missing` → Einer der drei Env-Vars fehlt im App Service.
- `Graph GET /sites/… failed (403)` → App hat `Sites.Selected`, aber noch keine Freigabe auf die konkrete Site (Schritt 2).
- `Graph token request failed (401)` → Client-Secret abgelaufen oder falsch kopiert.
- `Invalid SharePoint URL` → Quell-Referenz ist kein gültiger HTTPS-Link; erwartet wird `https://<tenant>.sharepoint.com/sites/<name>`.
