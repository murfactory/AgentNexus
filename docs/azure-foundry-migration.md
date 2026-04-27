# Azure AI Foundry — Setup & Migration

**Zweck:** Alle KI-Modell-Aufrufe im RSM Solution Nexus auf die **Azure AI Foundry-Datenzonen-Resource** in unserem Tenant umstellen. Ziel: keine externen KI-Calls mehr (Anthropic, OpenAI direkt, Z.ai/GLM), und alle Modell-Deployments in einer **EU-Datenzonen-konformen Foundry-Resource**.

**Update vom 2026-04-27:** Claude wurde verworfen (technisch + rechtlich). Wir setzen einheitlich auf **GPT-5.4 in Azure AI Foundry**.

**Stand im Code (nach PR #131):** Eine erste Datenzonen-Foundry-Resource mit GPT-5.4 ist bereits angelegt und wird im Feature *DevOps "Aus Dokument anlegen"* genutzt. Die Env-Vars `AZURE_FOUNDRY_GPT54_{ENDPOINT,DEPLOYMENT,API_KEY}` existieren in [azure-env.example](../azure-env.example). Alle anderen Features (Knowledge Base RAG, Dev Board Analyzer, Swarm, Agents, AL App Factory, Chat) hängen noch an externen Providern (Azure OpenAI Standard-Resource + Z.ai + Anthropic direkt + LangChain-OpenAI). Der Code-Umbau folgt im Anschluss an dieses Setup.

**Dieser Text ist für den Kollegen** mit Azure-Portal-Rechten, der die Foundry-Ressourcen erweitert.

---

## 1. Region & Datenzone

**Aktueller Stand:** Foundry-Resource liegt im **Speicherstandort West Europe** mit Deployment-Typ **Data Zone Standard (EUR)**. Inference wird durch Azure dynamisch innerhalb der EU-Datenzone geroutet, Input/Output/Processing bleiben in der EU. GDPR-konform.

Alle weiteren Modell-Deployments müssen in **derselben Resource** angelegt werden, damit sie automatisch in derselben Datenzone laufen. Kein Region-Wechsel nötig, kein zusätzlicher Hub.

---

## 2. Voraussetzungen

| # | Voraussetzung | Wo prüfen |
| --- | --- | --- |
| 1 | **Bestehende Foundry-Resource erreichbar** (für GPT-5.4) | Portal → Resource Group → Foundry/AI-Service-Resource. Endpoint endet auf `.openai.azure.com/` oder `.services.ai.azure.com/`. |
| 2 | **Datenzonen-Konfiguration aktiv** (bereits gegeben: Data Zone Standard EUR, Speicherstandort West Europe) | Bestätigt. |
| 3 | **Contributor- oder Owner-Rolle** auf der Resource Group | Resource Group → Access Control (IAM) |
| 4 | **Quota für GPT-5.4 + Embedding** | Foundry Portal → Operate → Quota. Default-Limits reichen für Dev/Staging; für Prod ggf. Quota-Increase über das [Azure-OpenAI Quota-Increase-Form](https://aka.ms/oai/stuquotarequest) |

**Kein Azure Marketplace nötig** (das wäre nur für Claude/Partner-Modelle relevant gewesen).
**Kein Enterprise-Agreement-Sondertyp nötig** für GPT-5.4.

---

## 3. Zu deployende Modelle

Alle in der **gleichen Foundry-Resource** (die für GPT-5.4 schon existiert, Speicherstandort West Europe / Data Zone Standard EUR). Deployment-Namen sind Vorschläge — wenn anders gewählt, bitte an Tim zurückmelden.

| # | Deployment-Name (Vorschlag) | Modell | Priorität | Wofür |
| --- | --- | --- | --- | --- |
| 1 | *(existiert schon)* | `gpt-5.4` | **Bereits da** | DevOps from Document — wird projektweit als Hauptmodell ausgerollt |
| 2 | `nexus-embedding` | `text-embedding-3-large` | **Muss** | Embeddings für RAG (Knowledge Base), Wissenssuche, Vektor-Index, Chat-Intent-Routing |
| 3 | `nexus-fast` | `gpt-5.4-mini` | Empfohlen | Günstige/schnelle Calls (Intent-Classification, einfache Klassifizierungen, hochfrequente Calls). Spart Tokens & Latenz vs. `gpt-5.4`. |

**Empfehlung für den ersten Schritt:** Nur #2 deployen. #3 kann nachgezogen werden, wenn klar ist, wo wir Tokens sparen wollen.

Wenn die bestehende Embedding-Konfiguration in der alten Standard-Azure-OpenAI-Resource (`AZURE_OPENAI_*`) bereits in einer EU-Datenzone läuft, könnten wir die theoretisch beibehalten — saubererer Schnitt ist aber, Embedding direkt in der neuen Datenzonen-Foundry-Resource zu deployen, damit am Ende **eine** Resource für alles steht.

---

## 4. Schritte im Azure-Portal

1. **Voraussetzungen prüfen** (Abschnitt 2).
2. **In der bestehenden Foundry-Resource** (die schon GPT-5.4 hostet):
   - Foundry Studio → Deployments → Create New Deployment
   - Modell: `text-embedding-3-large`
   - Deployment-Name: `nexus-embedding` (oder eigener Name)
   - Deployment-Typ: gleiche Konfiguration wie GPT-5.4 (Global Standard oder Data Zone Standard (EUR))
3. **Optional**: zweites Deployment für `gpt-5.4-mini` analog
4. **Endpoint + API-Key bestätigen** (sind dieselben wie für GPT-5.4 — die Resource hat *einen* Endpoint, nur die Deployment-Namen unterscheiden sich)
5. **Zurück an Tim:** Deployment-Name(n) für Embedding (und ggf. Mini). Endpoint/Key sind ja schon im Staging/Prod App Service hinterlegt.

---

## 5. Was danach im Code passiert (FYI, keine Action für den Kollegen)

Nach dem Embedding-Deployment baue ich:

- **Komplette Entrümpelung** der externen Provider-Pfade aus [shared/lib/ai/ai-service.ts](../shared/lib/ai/ai-service.ts) (Z.ai-Auto-Korrekturen, OpenAI-direkt, Anthropic-Fallback)
- Umstellung von `@langchain/openai` auf native Azure-Clients in [features/agents/](../features/agents/)
- Reduktion der Modell-Registry [shared/config/models.ts](../shared/config/models.ts) auf nur noch `gpt-5.4` (und ggf. `gpt-5.4-mini`)
- Umstellung aller Defaults in [shared/config/defaults.ts](../shared/config/defaults.ts) — `DEFAULT_CHAT_MODEL`, `DEFAULT_EMBEDDING_MODEL`, `DEFAULT_BC_ANALYZER_MODEL`, `DEFAULT_AGENT_MODEL`, `DEFAULT_INTENT_MODEL` zeigen alle auf die Foundry-Resource
- Löschung von `DEFAULT_CLAUDE_MODEL` und [shared/lib/services/claude-code-service.ts](../shared/lib/services/claude-code-service.ts)
- Entfernung aus [package.json](../package.json): `openai`, `@anthropic-ai/sdk` (falls vorhanden), `@langchain/openai`
- Bereinigung der Env-Vars in Staging + Production App Service: alle `OPENAI_*`, `ANTHROPIC_*`, `AZURE_FOUNDRY_CLAUDE_*` Vars rausnehmen

Separate offene Frage: der **Dev Board Worker** auf der Azure VM nutzt aktuell die `claude` CLI (Anthropic direkt). Die lässt sich nicht 1:1 auf Foundry umbiegen — Optionen sind (a) Worker komplett umbauen auf Foundry-API + eigenen Tool-Loop oder (b) Automation-Feature pausieren bis Klarheit. Klären wir nach dem Hauptumbau.

Detaillierter technischer Plan: [docs/superpowers/plans/2026-04-27-foundry-migration.md](superpowers/plans/2026-04-27-foundry-migration.md)

---

## 6. Kontext: Was nutzt die App aktuell an KI-Providern?

Stand 2026-04-27, nach PR #131:

| Provider / Pfad | Wie angebunden | Aktuell genutzt für | Soll-Zustand |
| --- | --- | --- | --- |
| **Azure AI Foundry — GPT-5.4 (Datenzone)** | `@ai-sdk/azure` via `getFoundryGpt54Model()` | Nur DevOps "Aus Dokument anlegen" | **Wird projektweit das einzige Modell** |
| Azure OpenAI Standard-Resource | `@ai-sdk/azure`, `openai` SDK direkt | Knowledge Base RAG, Embeddings, Intent-Classification | **Wird in Foundry-Datenzonen-Resource konsolidiert** |
| OpenAI direkt (api.openai.com) | `openai` SDK | Generische Fallbacks in `ai-service.ts` | **Weg** |
| Z.ai / GLM (api.z.ai) | `openai` SDK gegen Z.ai-Proxy | GLM-Modelle, Claude-via-Z.ai | **Weg** |
| Anthropic direkt (api.anthropic.com) | fetch | `claude-code-service.ts`, Chat-Fallback | **Weg** |
| LangChain-OpenAI | `@langchain/openai` | LangGraph-Agents (Swarm-Engine, Debug-Agent) | **Weg, ersetzt durch native Azure** |
| Azure AI Search | Eigene Azure-Ressource | Vektor-/Hybrid-Suche | Bleibt |
| Azure Document Intelligence | Eigene Azure-Ressource | OCR (Bilder, gescannte PDFs) | Bleibt |

**Fazit nach Migration:** Alle KI-Calls laufen über *eine* Foundry-Resource (Datenzone, EU). Keine externen API-Endpoints, keine Z.ai-Logik, kein Anthropic-direct, kein LangChain-OpenAI mehr im Code.
