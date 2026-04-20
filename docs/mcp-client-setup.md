# MCP-Server: Client-Setup für Berater

Dieser Guide zeigt, wie du Claude Desktop, Claude Code oder andere MCP-Clients so konfigurierst, dass du auf den RSM-Knowledge-Base-MCP-Server zugreifen kannst.

## Voraussetzungen

- Dein Entra-Account hat den `knowledge`-Tile im Nexus-Workspace aktiviert (falls nicht: bitte Admin)
- Azure CLI installiert und eingeloggt: `az login`

## Schritt 1: Token holen

```bash
az account get-access-token \
  --resource api://<MCP_ENTRA_CLIENT_ID> \
  --query accessToken -o tsv
```

(`MCP_ENTRA_CLIENT_ID` ist die App-Registration-ID des MCP-Servers — frag den Admin.)

Der Token ist 1 Stunde gültig. Refresh per erneutem Aufruf.

## Schritt 2a: Claude Desktop konfigurieren

Datei `%APPDATA%\Claude\claude_desktop_config.json` (Windows) bzw. `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "rsm-knowledge": {
      "type": "http",
      "url": "https://rsm-nxs-prd-8r2.azurewebsites.net/api/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN-HIER-EINFÜGEN>"
      }
    }
  }
}
```

Claude Desktop neu starten. In der Tool-Leiste erscheint `rsm-knowledge` mit 5 Tools.

## Schritt 2b: Claude Code konfigurieren

```bash
claude mcp add rsm-knowledge \
  --type http \
  --url https://rsm-nxs-prd-8r2.azurewebsites.net/api/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

## Tools-Überblick

| Tool | Was es tut |
|---|---|
| `list_customers` | Liste deiner Kunden |
| `get_customer_profile(slug)` | Auto-Profil + Notizen |
| `search(slug?, query, topK?)` | Federated Semantic Search |
| `get_source(slug, source)` | Voller Dateiinhalt |
| `ask(slug, messages)` | Multi-Turn-Chat mit Quellen |

## Troubleshooting

- **HTTP 401:** Token abgelaufen → neu holen
- **HTTP 403 "knowledge tile not enabled":** Admin muss Tile im `/workspace`-UI aktivieren
- **HTTP 403 "Kein Zugriff auf diesen Kunden":** Admin-Scope-Einschränkung; nur erlaubte Kunden sichtbar
- **HTTP 429:** Rate-Limit erreicht (60/min). Kurz warten.
- **HTTP 401 von außerhalb:** IP-Allowlist — VPN verbinden, dann nochmal
