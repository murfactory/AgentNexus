# Azure Deployment — RSM Solution Nexus

## Übersicht

| | Staging | Prod |
|---|---|---|
| **URL** | `https://rsm-nxs-stg-4q7.azurewebsites.net` | `https://rsm-nxs-prd-8r2.azurewebsites.net` |
| **App Service Plan** | `asp-nexus-staging` (F1 Free) | `asp-nexus-prod` (B1, ~€13/Monat) |
| **Region** | Germany West Central | West Europe (kein B1 in GWC verfügbar) |
| **DB** | `nexus-staging` | `nexus-prod` |
| **Kosten** | €0 | ~€13/Monat |

**Resource Group:** `rsm-solution-nexus`  
**Subscription:** `Azure subscription 1` (bc720052-7a5c-448a-950f-102ba248df8c)

---

## Deployment-Flow

- **Push auf `main`** → automatisch auf Staging deployen
- **Workflow Dispatch → "production"** → manuell auf Prod deployen

### GitHub Actions

Workflow: `.github/workflows/deploy.yml`

1. `npm ci` + `npm run build` (mit Placeholder-Env-Vars für Build-Zeit)
2. Standalone-Output vorbereiten: `public/` + `.next/static/` in `.next/standalone/` kopieren
3. Als ZIP deployen via `az webapp deploy`
4. Startup-Befehl: `node server.js`

**Secrets im Repo:**
- `AZURE_CREDENTIALS` — Service Principal JSON (Contributor auf Resource Group)
- `AZURE_WEBAPP_PUBLISH_PROFILE_STAGING` — Publish Profile Staging (wird aktuell nicht mehr genutzt)
- `AZURE_WEBAPP_PUBLISH_PROFILE_PROD` — Publish Profile Prod (wird aktuell nicht mehr genutzt)

---

## Next.js Konfiguration

`next.config.ts` muss `output: 'standalone'` haben — ohne das gibt es keinen `server.js` Einstiegspunkt:

```ts
const nextConfig: NextConfig = {
  output: 'standalone',
  // ...
};
```

---

## Auth-Setup

### Was funktioniert
- **NextAuth v5** mit Microsoft Entra ID — einzige Auth-Schicht
- Login via `@rsmmicrosoft.com` Account

### Was NICHT funktioniert / zu vermeiden
- **Easy Auth (Azure App Service Authentication) + NextAuth gleichzeitig** → führt zu Redirect-Loops und 401-Fehlern. Immer nur eine Auth-Schicht nutzen.
- Easy Auth muss deaktiviert sein: `az webapp auth-classic update --name <app> --resource-group <rg> --enabled false`

### Entra ID App-Registrierung (NextAuth)
- **App ID:** `a7abe9b4-dddc-485d-a755-d3e5a2e3bae3`
- **Redirect URIs:**
  - `http://localhost:3000/api/auth/callback/microsoft-entra-id`
  - `https://rsm-nxs-stg-4q7.azurewebsites.net/api/auth/callback/microsoft-entra-id`
  - `https://rsm-nxs-prd-8r2.azurewebsites.net/api/auth/callback/microsoft-entra-id`

### GitHub OAuth (noch nicht vollständig konfiguriert)
- Client ID: `Ov23g49ZSdXbG9rvNmib`
- Callback URL für Staging/Prod muss in der GHE OAuth App noch eingetragen werden:
  - `https://rsm-nxs-stg-4q7.azurewebsites.net/api/auth/callback/github`
  - `https://rsm-nxs-prd-8r2.azurewebsites.net/api/auth/callback/github`
- Ort: `https://rsm-es-microsoft.ghe.com/settings/applications`

---

## Pflicht-Umgebungsvariablen (App Service)

Diese müssen zwingend gesetzt sein — ohne sie startet die App nicht korrekt:

| Variable | Wert |
|---|---|
| `AUTH_TRUST_HOST` | `true` — Pflicht hinter Azure Load Balancer, sonst UntrustedHost-Fehler |
| `NEXTAUTH_URL` | `https://<app-name>.azurewebsites.net` |
| `AUTH_URL` | `https://<app-name>.azurewebsites.net` |

Alle anderen Variablen werden per PowerShell-Skript aus `.env.local` gesetzt.

---

## Env Vars setzen (bei Bedarf neu)

```powershell
# Skript liest .env.local und setzt alle Variablen
$envFile = ".\Nexus-App\.env.local"
$appName = "rsm-nxs-stg-4q7"  # oder rsm-nxs-prd-8r2
$resourceGroup = "rsm-solution-nexus"
$settings = @()

Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -eq "" -or $line.StartsWith("#")) { return }
    $idx = $line.IndexOf("=")
    if ($idx -lt 0) { return }
    $key = $line.Substring(0, $idx).Trim()
    $value = $line.Substring($idx + 1).Trim()
    if ($key -eq "AZURE_SQL_DATABASE_staging") { return }
    $settings += "$key=$value"
}

az webapp config appsettings set --name $appName --resource-group $resourceGroup --settings $settings --output none
```

Danach zusätzlich:

```powershell
az webapp config appsettings set --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus `
  --settings AUTH_TRUST_HOST=true `
             NEXTAUTH_URL="https://rsm-nxs-stg-4q7.azurewebsites.net" `
             AUTH_URL="https://rsm-nxs-stg-4q7.azurewebsites.net"
```

---

## Bekannte Fallstricke

| Problem | Ursache | Fix |
|---|---|---|
| `UntrustedHost` Fehler in Logs | NextAuth vertraut internem Azure-Host nicht | `AUTH_TRUST_HOST=true` setzen |
| DNS-Fehler auf internem Hostname (`daebae96132d`) | `NEXTAUTH_URL` / `AUTH_URL` nicht gesetzt | Beide Variablen auf die öffentliche URL setzen |
| 401 nach Microsoft Login | Easy Auth + NextAuth Konflikt | Easy Auth deaktivieren |
| `redirect_uri not associated` | Callback-URL fehlt in Entra-ID App-Registrierung | URL in `az ad app update` eintragen |
| B1 nicht verfügbar in Germany West Central | Kapazitätsengpass | West Europe als Region nutzen |
| Startup Timeout (10 min) | `node server.js` findet keine Datei oder App crasht | Logs prüfen: `az webapp log tail` |
| Cache-Problem nach Auth-Änderungen | Browser cached alte Redirects | Inkognito-Fenster nutzen |

---

## Nützliche Befehle

```powershell
# Logs live anschauen
az webapp log tail --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus

# App neu starten
az webapp restart --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus

# Env Vars anzeigen (Werte werden als null maskiert — ist normal)
az webapp config appsettings list --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus

# Easy Auth Status prüfen
az webapp auth-classic show --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus --query "enabled"

# Neue Env Var hinzufügen
az webapp config appsettings set --name rsm-nxs-stg-4q7 --resource-group rsm-solution-nexus --settings KEY=value
```
