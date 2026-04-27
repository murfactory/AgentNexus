# Plan: Vollständige Migration auf Azure AI Foundry (GPT-5.4 only)

**Datum:** 2026-04-27
**Status:** Entwurf — wartet auf Embedding-Deployment durch Kollegen
**Verwandt:** [docs/azure-foundry-migration.md](../../azure-foundry-migration.md) (User-facing Briefing)

## Ziel

Alle KI-Modell-Aufrufe der App laufen ausschließlich über die Azure AI Foundry-Datenzonen-Resource in unserem Tenant. Externe Provider (OpenAI direkt, Anthropic direkt, Z.ai/GLM) und Wrapper, die diese voraussetzen (`@langchain/openai`, `openai` npm-SDK), werden vollständig entfernt. Einziges Chat-Modell: `gpt-5.4`. Embedding: `text-embedding-3-large` auf derselben Foundry-Resource. Optional: `gpt-5.4-mini` für günstige Calls.

## Begründung

- **Rechtlich:** Externe API-Calls verlassen den EU Data Boundary, was unsere Compliance-Anforderungen verletzt.
- **Technisch:** Claude-Foundry-Kontingent ist nicht verfügbar — Plan vom 2026-04-21, Claude als Hauptmodell zu nutzen, ist hinfällig. Z.ai ist sowieso nicht-EU.
- **Vereinfachung:** Eine Resource, ein Provider, ein zentraler Helper — weniger Wartungsaufwand.

## Voraussetzung (blockierend)

Embedding-Deployment (`text-embedding-3-large`) auf der bestehenden Foundry-Datenzonen-Resource. Wird vom Azure-Kollegen erledigt. Deployment-Name muss zurückgemeldet werden.

## Phasen

### Phase 1: Foundry-Resource erweitern (Kollege im Portal)
- `text-embedding-3-large` deployen (gleiche Resource wie `gpt-5.4`)
- Optional: `gpt-5.4-mini` deployen
- Deployment-Namen an Tim zurückmelden

### Phase 2: AI-Service entrümpeln
**Datei:** [shared/lib/ai/ai-service.ts](../../../shared/lib/ai/ai-service.ts)

- `getAIModel()`: nicht-Azure-Pfad (Z.ai-URL-Auto-Korrekturen Z. 64–82, OpenAI-Client Z. 86–99) komplett löschen. Nur noch Foundry-GPT54-Pfad.
- `getVercelAIModel()`: analog. OpenAI-Compat-Provider (Z. 309–328) löschen.
- `generateCompletion()`: zweiten Branch (else-Zweig ab Z. 231 mit `client.chat.completions.create`) löschen. Modell-Normalisierung für GLM (Z. 196–206) löschen.
- `getFoundryClaudeModel()` löschen (Z. 121–143).
- Imports `OpenAI from 'openai'` und `createOpenAI from '@ai-sdk/openai'` entfernen.

Resultat: `ai-service.ts` enthält nur noch einen einzigen Pfad — Foundry GPT-5.4 (und optional Mini), via `createAzure` aus `@ai-sdk/azure`.

### Phase 3: Defaults + Modell-Registry umstellen
**Dateien:** [shared/config/defaults.ts](../../../shared/config/defaults.ts), [shared/config/models.ts](../../../shared/config/models.ts)

`defaults.ts`:
- `DEFAULT_CHAT_MODEL` = `'gpt-5.4'`
- `DEFAULT_EMBEDDING_MODEL` = neuer Foundry-Embedding-Deployment-Name (über neue Env-Var, z.B. `AZURE_FOUNDRY_EMBEDDING_DEPLOYMENT`)
- `DEFAULT_ANALYSIS_MODEL` = `'gpt-5.4'`
- `DEFAULT_AGENT_MODEL` = `'gpt-5.4'`
- `DEFAULT_INTENT_MODEL` = `'gpt-5.4-mini'` (falls deployed) sonst `'gpt-5.4'`
- `DEFAULT_BC_ANALYZER_MODEL` = `'gpt-5.4'`
- `DEFAULT_CLAUDE_MODEL` löschen

`models.ts`:
- `AVAILABLE_MODELS` reduzieren auf nur `gpt-5.4` (und ggf. `gpt-5.4-mini`). Alle GLM-, Claude-, gpt-4o-, azure-openai-Einträge raus.

### Phase 4: Feature-spezifische Cleanups
- [shared/lib/services/claude-code-service.ts](../../../shared/lib/services/claude-code-service.ts): **Datei löschen**. Alle Aufrufer suchen und auf `generateCompletion('gpt-5.4', ...)` umstellen.
- [features/dev-board/lib/bc-task-analyzer.ts](../../../features/dev-board/lib/bc-task-analyzer.ts): nutzt `DEFAULT_BC_ANALYZER_MODEL` — durch Phase 3 automatisch erledigt. Vision-Input-Handling testen (`gpt-5.4` unterstützt Text+Image).
- [app/api/chat/route.ts](../../../app/api/chat/route.ts): Anthropic-Fallback-Pfad (~Z. 151–160) löschen. Nur noch Foundry.
- [app/api/knowledge-base/service.ts](../../../app/api/knowledge-base/service.ts): Embedding-Aufruf von Standard-Azure-OpenAI-Resource auf neue Foundry-Resource umbiegen (entweder über `DEFAULT_EMBEDDING_MODEL` + neue Env-Vars oder eigenen Helper).
- [shared/lib/rag/rag-search.ts](../../../shared/lib/rag/rag-search.ts): analog Embedding-Quelle umstellen.
- [features/agents/lib/langgraph-engine.ts](../../../features/agents/lib/langgraph-engine.ts) und [features/agents/lib/specialized/debug-agent.ts](../../../features/agents/lib/specialized/debug-agent.ts): `ChatOpenAI` aus `@langchain/openai` durch native Azure-Anbindung ersetzen. Optionen:
  - (a) Eigenen LangChain-Wrapper schreiben um `getVercelAIModel('gpt-5.4')`
  - (b) LangChain durch direkte Vercel-AI-SDK-Aufrufe ersetzen (mehr Refactor, aber sauberer)
  - Empfehlung: (a) zuerst, weil minimaler Eingriff.
- [shared/lib/ai/ai-coding-agent.ts](../../../shared/lib/ai/ai-coding-agent.ts): hardcoded OpenAI-SDK-Aufrufe ersetzen durch `generateCompletion('gpt-5.4', ...)`.

### Phase 5: Env-Vars konsolidieren
**Dateien:** [azure-env.example](../../../azure-env.example), Azure App Service Configuration (Staging + Prod)

Aus `azure-env.example` entfernen:
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`
- `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`
- `AZURE_FOUNDRY_CLAUDE_*`
- `AZURE_OPENAI_KEY`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` (sofern wir die alte Standard-Resource ganz auflösen)
- `DEVOPS_PROPOSAL_MODEL` Override (Default ist eh schon `gpt-5.4`, kein Switch mehr nötig)

Hinzufügen:
- `AZURE_FOUNDRY_EMBEDDING_DEPLOYMENT=` (neuer Deployment-Name, gleiche Resource wie GPT-5.4)
- Optional: `AZURE_FOUNDRY_GPT54_MINI_DEPLOYMENT=`

In Staging + Prod App Service:
- Alle alten Vars löschen (`OPENAI_*`, `ANTHROPIC_*`, `AZURE_FOUNDRY_CLAUDE_*`)
- Neue Embedding-Var setzen
- Restart triggern

### Phase 6: Dependencies + tote Imports
**Datei:** [package.json](../../../package.json)

Entfernen:
- `openai`
- `@langchain/openai` (wenn Phase 4(a) gemacht wurde, prüfen ob LangChain selbst noch was braucht — `@langchain/langgraph` und `@langchain/core` sind LLM-agnostisch und können bleiben)
- `@anthropic-ai/sdk` (falls vorhanden)

`npm install` lokal, package-lock committen, build durchlaufen lassen, alle TypeScript-Fehler abarbeiten.

### Phase 7: Dev Board Worker (separat, nicht blockierend)
**Verzeichnis:** `scripts/dev-board-worker/`

Status quo: Worker auf Azure VM ruft `claude` CLI (Anthropic direkt). Geht nicht 1:1 auf Foundry um.

Optionen:
- (a) Worker auf Foundry GPT-5.4 + eigenes Tool-Loop umbauen — größerer Eingriff. Vorteil: Automation-Feature bleibt. Nachteil: Reproduktion der Claude-Code-CLI-Logik (Tool-Calling, File-Editing) ist Aufwand.
- (b) Automation-Feature pausieren — Worker abschalten, Dev-Board "Insights" und "Analyze" laufen weiter (über `bc-task-analyzer.ts` mit GPT-5.4), nur die "Auto-implement"-Funktion ist temporär weg.

Empfehlung: (b) als Sofortmaßnahme während des Umbaus, (a) als Folge-Initiative wenn der Bedarf da ist.

## Reihenfolge / Abhängigkeiten

Phase 1 muss vor allem anderen passieren (sonst kein Embedding-Deployment-Name).
Phasen 2 + 3 + 4 können parallel in einem PR gebündelt werden — sie hängen alle voneinander ab und ergeben einzeln keinen lauffähigen Stand.
Phase 5 zeitgleich mit dem Merge des PRs (Env-Vars vor App-Restart setzen).
Phase 6 als Folge-PR nach erfolgreichem Smoke-Test in Staging.
Phase 7 separat, kann jederzeit parallel laufen.

## Risiken

- **GPT-5.4 vs. Claude für Vision:** Der Dev-Board Analyzer hat aktuell mit Claude-Vision auf Screenshots/PDFs aus Tickets gearbeitet. GPT-5.4 unterstützt Text+Image, aber Output-Qualität auf BC-spezifischen Screenshots ist nicht 1:1 vergleichbar. **Test:** vor Prod-Rollout 5–10 reale Tickets durch beide Modelle laufen lassen, Output qualitativ prüfen.
- **Token-Limits:** GPT-5.4 hat 1 Mio Token Context, Output bis 128k — keine Engstellen erwartet.
- **Tool-Calling-Verhalten:** GLM und Claude verhalten sich beim Tool-Calling unterschiedlich. Swarm + Agents müssen nach dem Umbau im Browser durchgetestet werden (Scout-Agent, Builder-Agent, Coordinator).
- **Embedding-Migration:** Wenn die alte Standard-Azure-OpenAI-Resource und die neue Foundry-Resource unterschiedliche Embedding-Outputs liefern (sollten sie nicht, beide `text-embedding-3-large`), ist Re-Indizierung der Knowledge Base nötig. **Vor Cutover prüfen:** sind beide Deployments byte-identisch? Falls nein → Reindex einplanen.
- **App Service Env-Vars:** Reihenfolge zwischen "alte Vars löschen" und "Code deployen" muss stimmen, sonst läuft die App temporär auf nichts. Sicherer Weg: erst neue Vars setzen, dann Code deployen, dann alte Vars löschen.

## Definition of Done

- `grep -r "openai" --include="*.ts"` findet keine Imports mehr (nur Kommentare oder Doku-Referenzen)
- `grep -r "anthropic" --include="*.ts"` findet keine Imports mehr
- `grep -r "z.ai\|api.z.ai" --include="*.ts"` findet nichts mehr
- `package.json` enthält keine `openai`/`@langchain/openai`/`@anthropic-ai/sdk`
- App Service (Staging + Prod) hat keine `OPENAI_*`/`ANTHROPIC_*`/`AZURE_FOUNDRY_CLAUDE_*` Env-Vars mehr
- Manueller Smoke-Test in Staging über alle Features (Chat, Knowledge Base, Dev Board Analyze, AL App Factory, Swarm, DevOps from Document) ohne Fehler
- Dev Board Worker entweder umgebaut (a) oder offiziell pausiert (b)
