# Azure AI Foundry — Setup & Migration

**Zweck:** Alle KI-Modell-Aufrufe im RSM Solution Nexus auf Azure AI Foundry (in unserem Tenant) umstellen. Ziel ist, dass **keine KI-Calls mehr an externe Anbieter** (Anthropic direkt, OpenAI direkt, Z.ai/GLM) rausgehen — alles läuft nur noch über Azure.

**Status Quo im Code (Stand April 2026):** Die App nutzt aktuell einen Mix aus direktem Azure OpenAI, direktem Anthropic-API, OpenAI-SDK gegen Z.ai-Proxy und LangChain-OpenAI. Details siehe Ende dieses Dokuments.

**Dieser Text ist für den Kollegen**, der Azure-Portal-Rechte hat und die Foundry-Ressourcen anlegen kann. Der Code-Umbau passiert danach separat.

---

## 1. Region: Sweden Central

**Alle Foundry-Ressourcen müssen in `Sweden Central` angelegt werden.** Begründung:

- Es ist die einzige EU-Region, in der **Claude**-Modelle in Foundry verfügbar sind.
- West Europe, Germany West Central, France Central, Switzerland North, Norway East haben **kein Claude** — nur GPT-Modelle.
- Sweden Central ist als "EU Data Boundary"-Region klassifiziert — Input, Output und Processing bleiben in der EU (GDPR-konform).
- Deployment-Typ: **"Global Standard"** oder **"Data Zone Standard (EUR)"** — beide halten Daten in der EU.

Die bestehenden Azure-Ressourcen (Azure SQL, App Service, Azure AI Search, Document Intelligence) können bleiben, wo sie sind — Foundry-Endpoints in Sweden Central sind auch von anderen EU-Regionen aus nutzbar.

---

## 2. Voraussetzungen — bitte zuerst prüfen

Wenn einer dieser Punkte nicht erfüllt ist, funktioniert Claude in Foundry **nicht**, und wir müssten den Plan anpassen (Dev Board Analyzer würde dann auf GPT-5 statt Claude laufen).

| # | Voraussetzung | Wo prüfen / Wer |
|---|---|---|
| 1 | **Subscription-Typ = Enterprise Agreement (EA) oder MCA-E** | Azure Portal → Subscriptions → die entsprechende Subscription → Properties → "Offer" / "Billing Account Type". Claude in Foundry funktioniert *nicht* mit CSP-, Pay-As-You-Go-, Free-Trial- oder Startup-Credit-Subscriptions. |
| 2 | **Foundry-Projekt in Sweden Central anlegbar** | Portal → "Microsoft Foundry" / "Azure AI Foundry" suchen → Create Project → Region-Dropdown muss Sweden Central anzeigen |
| 3 | **Contributor- oder Owner-Rolle auf der Ziel-Resource-Group** | Resource Group → Access Control (IAM) → Role Assignments. Die Person, die die Deployments klickt, braucht das. |
| 4 | **Azure Marketplace-Freigabe** | Für Claude nötig (Claude wird über "Foundry Models from Partners" als Marketplace-Subscription deployed). Bei vielen Enterprise-Tenants hat Corporate IT den Marketplace gesperrt — ggf. muss "Enable Marketplace purchases" in den Subscription-Policies freigeschaltet werden. |
| 5 | **Quota-Request für Claude** | Nach dem ersten Deployment sind Limits bei 0 RPM / 0 TPM. Quota-Increase-Form einreichen: https://aka.ms/oai/stuquotarequest — nach Freigabe (Enterprise): 2 000 RPM / 2 Mio TPM für Opus/Sonnet, 4 000 / 4 Mio für Haiku |
| 6 | **Cognitive Services User-Rolle** für den App-Service-Identity | Wird später nachgereicht, sobald wir von API-Keys auf Entra-ID-Auth umstellen. Erstmal optional. |

**Besonders kritisch sind Punkt 1 und 4.** Wenn einer davon nicht geht, bitte bei mir (Tim) melden.

---

## 3. Zu deployende Modelle

Alle in Sweden Central, alle als "Global Standard"-Deployment. Die Deployment-Namen sind Vorschläge — wir können sie auch anders nennen, dann bitte die gewählten Namen an Tim zurückmelden, damit der Code die richtigen Namen nutzt.

| # | Deployment-Name (Vorschlag) | Modell-ID im Catalog | Priorität | Wofür |
|---|---|---|---|---|
| 1 | `nexus-chat` | `gpt-5.3-chat` (Preview) oder alternativ `gpt-5.2-chat` (Preview) | **Muss** | Chat, RAG-Antworten, Intent-Classification, AL-App-Factory, Dev-Board Insights |
| 2 | `nexus-embedding` | `text-embedding-3-large` | **Muss** | Embeddings für RAG (Knowledge Base), Wissenssuche, Vektor-Index |
| 3 | `nexus-claude-main` | `claude-sonnet-4-6` (Preview) | **Muss** (sofern Claude-Voraussetzungen erfüllt) | Dev Board Task-Analyzer inkl. Vision-Input (Screenshots, PDFs aus Tickets) |
| 4 | `nexus-reasoning` | `gpt-5.3-codex` oder `gpt-5.2-codex` | Optional | Komplexe Code-/Logik-Analysen, Swarm-Coordinator |
| 5 | `nexus-claude-heavy` | `claude-opus-4-7` (Preview) | Optional | Besonders komplexe Dev-Board-Analysen — kann auch später kommen |
| 6 | `nexus-fast` | `gpt-5.4-mini` oder `gpt-4o-mini` | Optional | Günstige/schnelle Calls (Intent, Klassifizierung) |

**Empfehlung für den ersten Durchlauf:** Nur #1, #2, #3 deployen. #4-6 können folgen, wenn der Bedarf da ist.

Claude-Modelle sind in Foundry aktuell alle als "Preview" gelistet — Microsoft/Anthropic haben sie aber als produktionsreif eingestuft. Kein Blocker.

---

## 4. Schritte im Azure-Portal

Grob in dieser Reihenfolge:

1. **Voraussetzungen prüfen** (Abschnitt 2). Falls #1 oder #4 nicht erfüllt: Tim kontaktieren, bevor weitergemacht wird.

2. **Azure AI Foundry Hub + Project anlegen**
   - Portal → "Microsoft Foundry" / "Azure AI Foundry" → Create Hub
   - Region: **Sweden Central**
   - Resource Group: neu anlegen (Vorschlag: `rg-nexus-ai-foundry-swedencentral`) oder existierende Nexus-RG nutzen
   - Danach: Create Project innerhalb des Hubs

3. **Modelle deployen** (jeweils im Foundry Studio → Deployments → Create New Deployment)
   - Modell aus Catalog auswählen
   - Deployment-Name vergeben (siehe Tabelle Abschnitt 3)
   - Deployment-Typ: **Global Standard**
   - Bei Claude-Modellen: Hinweis auf Marketplace-Subscription bestätigen

4. **Endpoint + API-Key rausschreiben**
   - Foundry Project → Overview → "Endpoints and keys" bzw. "API keys"
   - Für GPT-/Embedding-Modelle: Azure OpenAI-Endpoint im Format `https://<resource-name>.openai.azure.com/`
   - Für Claude-Modelle: separater Anthropic-kompatibler Endpoint im Format `https://<resource-name>.services.ai.azure.com/anthropic`
   - API-Keys (oder später: Entra-ID-Auth aktivieren)

5. **Quota-Request** für Claude stellen (https://aka.ms/oai/stuquotarequest), falls noch nicht passiert

6. **Zurück an Tim:** Endpoint-URLs + Deployment-Namen + API-Keys (sicher, z.B. via Teams 1:1-Chat oder Keyvault-Referenz) — damit kann ich den Code-Umbau starten.

---

## 5. Was danach im Code passiert (FYI, keine Action für den Kollegen)

Nach erfolgreichem Setup baue ich:

- Entfernung aller externen Provider-Pfade (Z.ai, direktes OpenAI, direktes Anthropic) aus `shared/lib/ai/ai-service.ts`, `shared/lib/services/claude-code-service.ts`, `app/api/chat/route.ts`
- Umstellung von `@langchain/openai` auf native Azure-Clients in `features/agents/`
- Reduktion der Modell-Registry (`shared/config/models.ts`) auf die in Foundry deployten Modelle
- Neue Env-Variablen in Staging + Production App Service (z.B. `AZURE_AI_FOUNDRY_ENDPOINT`, Deployment-Namen, API-Key via Key Vault)
- Entfernung der alten Env-Variablen (`OPENAI_*`, `ANTHROPIC_*`, Z.ai-URLs)

Separate Frage, die wir später noch klären müssen: der **Dev Board Worker** auf der Azure VM nutzt die `claude` CLI (Anthropic direkt). Die lässt sich nicht trivial auf Foundry umbiegen — da müssen wir entweder den Worker umbauen oder das Automation-Feature pausieren.

---

## 6. Kontext: Was nutzt die App aktuell an KI-Providern?

Zur Transparenz für den Kollegen — das ist der Ist-Zustand, den wir ablösen wollen:

| Provider | Wie angebunden | Modelle | Muss weg? |
|---|---|---|---|
| Azure OpenAI (in unserem Tenant) | `@ai-sdk/azure` | gpt-4o, gpt-5.2-chat, text-embedding-3-large | Nein — bleibt, wird nur konsolidiert |
| OpenAI direkt | `openai` npm-SDK gegen api.openai.com | gpt-4o | **Ja** |
| Z.ai / GLM (China-Proxy für Claude & GLM-Modelle) | `openai` SDK gegen api.z.ai | glm-5, glm-4.7, claude-3-5-sonnet, claude-sonnet-4.5, claude-opus-4.5 | **Ja** |
| Anthropic direkt | fetch gegen api.anthropic.com | claude-3-5-sonnet-20241022 | **Ja** |
| LangChain-OpenAI | `@langchain/openai` (in features/agents) | gpt-4o | **Ja** (ersetzen durch Azure-Native) |
| Azure AI Search | Eigene Azure-Ressource | — | Bleibt |
| Azure Document Intelligence | Eigene Azure-Ressource | prebuilt-read (OCR) | Bleibt |

**Fazit:** Nach der Migration laufen alle KI-Calls über **einen** Anbieter (Azure AI Foundry in Sweden Central, unser Tenant). Keine externen API-Endpoints mehr im Code.
