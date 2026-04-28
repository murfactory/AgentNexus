# Graph Report - RSM-Solution-Nexus  (2026-04-28)

## Corpus Check
- 648 files · ~523,594 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2288 nodes · 3828 edges · 57 communities detected
- Extraction: 66% EXTRACTED · 34% INFERRED · 0% AMBIGUOUS · INFERRED: 1306 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 20|Community 20]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]
- [[_COMMUNITY_Community 25|Community 25]]
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 29|Community 29]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 60|Community 60]]
- [[_COMMUNITY_Community 64|Community 64]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 76|Community 76]]
- [[_COMMUNITY_Community 158|Community 158]]
- [[_COMMUNITY_Community 266|Community 266]]
- [[_COMMUNITY_Community 267|Community 267]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 295 edges
2. `getPool()` - 275 edges
3. `GET()` - 265 edges
4. `DELETE()` - 104 edges
5. `PATCH()` - 89 edges
6. `PUT()` - 44 edges
7. `AzureDevOpsService` - 34 edges
8. `processIssue()` - 30 edges
9. `indexContent()` - 27 edges
10. `getUserByEmail()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `POST()` --calls--> `createAgentGraph()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\agents\lib\langgraph-engine.ts
- `POST()` --calls--> `safeParse()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → shared\lib\mcp\handlers\get-profile.ts
- `POST()` --calls--> `isGlobalAdminOrManager()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\projektplaner\lib\rbac.ts
- `GET()` --calls--> `listConnectors()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → shared\lib\connectors\registry.ts
- `GET()` --calls--> `getDevOpsServiceForProjektplaner()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\projektplaner\lib\devops\decisions-risks-client.ts

## Hyperedges (group relationships)
- **Azure Foundry Migration Program** — foundry_migration_setup, plan_foundry_migration, devops_from_document_feature, foundry_gpt54, foundry_embedding_deployment [EXTRACTED 0.95]
- **Projektplaner V2 Split (PR A + PR B + Spec)** — spec_projektplaner_v2, plan_projektplaner_v2_pr_a, plan_projektplaner_v2_pr_b, projektplaner_blob_setup, projektplaner_devops_setup [EXTRACTED 0.95]
- **Resource Planner Hours-Switch + Polish Iteration** — spec_resource_planner_weekly_hours, plan_resource_planner_weekly_hours, spec_resource_planner_polish [EXTRACTED 0.90]

## Communities

### Community 0 - "Community 0"
Cohesion: 0.01
Nodes (151): del(), delGroup(), patchHours(), submit(), AzureDevOpsService, walk(), handleCancel(), loadEvents() (+143 more)

### Community 1 - "Community 1"
Cohesion: 0.02
Nodes (70): requireAdmin(), fail(), ok(), canAccessCustomer(), loadCustomerAccess(), requireCustomerAccess(), deleteCustomer(), getCustomerBySlug() (+62 more)

### Community 2 - "Community 2"
Cohesion: 0.02
Nodes (184): computeOverbookings(), computeWeeklyUsage(), createAssignment(), deleteAllocation(), deleteAssignmentGroup(), getAllocation(), getAssignmentGroupHeader(), listAllocations() (+176 more)

### Community 3 - "Community 3"
Cohesion: 0.02
Nodes (77): buildClaudePrompt(), buildReviewPrompt(), createPullRequest(), runAutomation(), runClaudeCode(), runGit(), analyzeWorkItemWithClaude(), buildAnalysisPrompt() (+69 more)

### Community 4 - "Community 4"
Cohesion: 0.02
Nodes (97): AI-Service Cleanup (remove OpenAI/Z.ai/Anthropic paths), Agent Factory (Workflow Builder), Agent Squad (Multi-Agent Chat), AL-App Factory Feature, Dev Board (Kanban + DevOps Sync), DevOps & Project Module, 40 VerbesserungsvorschlÃ¤ge, Knowledge Base Feature (+89 more)

### Community 5 - "Community 5"
Cohesion: 0.03
Nodes (46): askHandler(), writeAuditLog(), withAudit(), CacheLayer, escapeOData(), collectContext(), decodeSourcesHeader(), send() (+38 more)

### Community 6 - "Community 6"
Cohesion: 0.05
Nodes (51): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+43 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (33): addContact(), removeContact(), saveContact(), remove(), toggleEnabled(), triggerSync(), load(), extractExcelText() (+25 more)

### Community 8 - "Community 8"
Cohesion: 0.07
Nodes (50): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+42 more)

### Community 9 - "Community 9"
Cohesion: 0.06
Nodes (45): client(), deleteBlob(), getDownloadUrl(), uploadBuffer(), createDecision(), deleteDecision(), getDecision(), listDecisions() (+37 more)

### Community 10 - "Community 10"
Cohesion: 0.06
Nodes (50): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+42 more)

### Community 11 - "Community 11"
Cohesion: 0.06
Nodes (27): requireCustomerIndices(), getModelFor(), IndexManager, ensureIndex(), getClients(), main(), parseArgs(), walkAL() (+19 more)

### Community 12 - "Community 12"
Cohesion: 0.07
Nodes (32): buildResultSummary(), createAgentsFromFlowV3(), evaluateCondition(), findReadyNodes(), formatRuntime(), initializeFlowState(), isSwarmPaused(), processCompletedNode() (+24 more)

### Community 13 - "Community 13"
Cohesion: 0.08
Nodes (27): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), copyPngToClipboard(), downloadMmd() (+19 more)

### Community 14 - "Community 14"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 15 - "Community 15"
Cohesion: 0.08
Nodes (14): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), handleDevelopApp(), handleSendMessage() (+6 more)

### Community 16 - "Community 16"
Cohesion: 0.13
Nodes (23): canDeleteLead(), canEditLead(), canSeeLead(), createContact(), deleteContact(), listContacts(), requireLeadAccess(), rowToContact() (+15 more)

### Community 17 - "Community 17"
Cohesion: 0.1
Nodes (16): handleAddSkill(), handleLabelChange(), handleRemoveSkill(), handleToggleTool(), update(), updateConfig(), createMessageLeadTool(), createMessageUserTool() (+8 more)

### Community 18 - "Community 18"
Cohesion: 0.14
Nodes (18): formatWeekOption(), weekFromClientX(), generatePptx(), bullets(), dot(), escapeHtml(), renderHistoryPdf(), snapshotPage() (+10 more)

### Community 19 - "Community 19"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 20 - "Community 20"
Cohesion: 0.12
Nodes (15): AICodingAgent, buildAzureModel(), generateCompletion(), generateCompletionWithTools(), getAIModel(), getVercelAIModel(), deepResearchLead(), normalize() (+7 more)

### Community 21 - "Community 21"
Cohesion: 0.1
Nodes (21): Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image), DevOps from Document Implementation Plan, Vercel AI SDK streamObject + Zod Proposal Schema, AI-Service Cleanup (Phase 2), Dev Board Worker Pause/Refactor (Phase 7), Foundry Migration Plan (GPT-5.4 only), Rationale: EU Data Boundary Compliance (+13 more)

### Community 22 - "Community 22"
Cohesion: 0.12
Nodes (18): ADO Custom WIT 'Decision', ADO Inherited Process (RSM Projektplaner), ADO Custom WIT 'Risk' (P/I/Mitigation), Azure Storage Account (rsmnxsstgprd / rsmnxsstgstg), shared/lib/services/blob-storage.ts, Old /decisions /risks Routes 410 Gone, decisions-risks-client.ts (WIQL + Mapping), History PDF Export (Puppeteer) (+10 more)

### Community 23 - "Community 23"
Cohesion: 0.11
Nodes (19): Migration 017 Azure Search indexed_at Field, Kunden-Hub Design Spec V1, Auto-Profile Generation via Claude, Customers Table (Migration 015), nexus-patterns-global Federated Index, Deep Research via Swarm V2 Flow, AI Enrichment via Web-Search, Leads Tile Design Spec (+11 more)

### Community 24 - "Community 24"
Cohesion: 0.19
Nodes (13): extractDocxText(), classifyByMime(), collectWorkItemAttachments(), extractFromHtml(), extractRelations(), guessNameFromUrl(), isDevOpsAttachmentUrl(), parsePdfToText() (+5 more)

### Community 25 - "Community 25"
Cohesion: 0.12
Nodes (8): CustomerHubDetail(), DevOpsDashboard(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle(), TranscriptsPage()

### Community 26 - "Community 26"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 27 - "Community 27"
Cohesion: 0.18
Nodes (4): handleSend(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 28 - "Community 28"
Cohesion: 0.25
Nodes (7): createNewChat(), createSession(), deleteSession(), handleAgentChange(), handleSendMessage(), scrollToBottom(), updateSessionMessages()

### Community 29 - "Community 29"
Cohesion: 0.2
Nodes (10): Plan: Resource Planner Wochenstunden, 1W Day-Granularity Zoom (Mo-Fr), Date Input Dark-Theme Calendar Icon, Soll/Ist Auslastungsbalken pro Wochen-Cell, ResourceAllocations Hours-Schema (Migration daysâ†’hours), Modal Backdrop Click Fix (no-close-on-drag), UserDetailSheet (Capacity & Role Edit), workday_start/workday_end Columns (Migration 032) (+2 more)

### Community 31 - "Community 31"
Cohesion: 0.22
Nodes (1): handlePauseResume()

### Community 32 - "Community 32"
Cohesion: 0.25
Nodes (2): AgentMetrics, TelemetryService

### Community 34 - "Community 34"
Cohesion: 0.46
Nodes (7): confirmTarget(), ensureTrackingTable(), getAppliedMigrations(), main(), pickDatabase(), recordApplied(), splitBatches()

### Community 35 - "Community 35"
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 36 - "Community 36"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 37 - "Community 37"
Cohesion: 0.38
Nodes (4): setTab(), detectSourceType(), handleSubmit(), reset()

### Community 38 - "Community 38"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 39 - "Community 39"
Cohesion: 0.4
Nodes (2): DevOpsService, getAzDevConnection()

### Community 40 - "Community 40"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 41 - "Community 41"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 43 - "Community 43"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 44 - "Community 44"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 46 - "Community 46"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 48 - "Community 48"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 49 - "Community 49"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 50 - "Community 50"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 52 - "Community 52"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 55 - "Community 55"
Cohesion: 0.5
Nodes (4): Feedback Widget Implementation Plan, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 56 - "Community 56"
Cohesion: 0.5
Nodes (4): Reuse webSearchTool + generateCompletion Rationale, INT user_id (not NVARCHAR) Rationale, Leads Tile M1 Base CRM Plan, Leads Tile M2 Enrichment Plan

### Community 57 - "Community 57"
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 60 - "Community 60"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 64 - "Community 64"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 65 - "Community 65"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 76 - "Community 76"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 158 - "Community 158"
Cohesion: 1.0
Nodes (2): Doc Generator M1 Foundation Plan, VARBINARY(MAX) vs Blob Storage MVP Rationale

### Community 266 - "Community 266"
Cohesion: 1.0
Nodes (1): Improvement Suggestions (40 items)

### Community 267 - "Community 267"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

## Knowledge Gaps
- **103 isolated node(s):** `Improvement Suggestions (40 items)`, `i18n/routing.ts Configuration`, `LanguageSwitcher Component`, `App Directory Refactor to [locale]/`, `Next.js Bootstrap README` (+98 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 31`** (9 nodes): `swarm-dashboard-v2.tsx`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`, `mapAgentsV2toV1()`, `mapMessagesV2toV1()`, `mapRoleColorToV1Role()`, `mapTasksV2toV1()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 32`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 36`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 39`** (6 nodes): `DevOpsService`, `.constructor()`, `.createWorkItem()`, `.getWorkItem()`, `getAzDevConnection()`, `devops-service.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 40`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 43`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 44`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 46`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 48`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 49`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 50`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 57`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 60`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 64`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 65`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 158`** (2 nodes): `Doc Generator M1 Foundation Plan`, `VARBINARY(MAX) vs Blob Storage MVP Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 266`** (1 nodes): `Improvement Suggestions (40 items)`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 267`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 3` to `Community 0`, `Community 1`, `Community 2`, `Community 5`, `Community 6`, `Community 7`, `Community 39`, `Community 9`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 16`, `Community 18`, `Community 20`, `Community 24`?**
  _High betweenness centrality (0.257) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 1` to `Community 0`, `Community 2`, `Community 3`, `Community 5`, `Community 6`, `Community 7`, `Community 9`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 16`, `Community 22`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **Why does `getPool()` connect `Community 2` to `Community 0`, `Community 1`, `Community 3`, `Community 5`, `Community 6`, `Community 7`, `Community 9`, `Community 10`, `Community 41`, `Community 12`, `Community 13`, `Community 11`, `Community 16`, `Community 17`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Are the 174 inferred relationships involving `POST()` (e.g. with `requireTileAccess()` and `createAgentGraph()`) actually correct?**
  _`POST()` has 174 INFERRED edges - model-reasoned connections that need verification._
- **Are the 268 inferred relationships involving `getPool()` (e.g. with `GET()` and `POST()`) actually correct?**
  _`getPool()` has 268 INFERRED edges - model-reasoned connections that need verification._
- **Are the 137 inferred relationships involving `GET()` (e.g. with `requireTileAccess()` and `getPool()`) actually correct?**
  _`GET()` has 137 INFERRED edges - model-reasoned connections that need verification._
- **Are the 60 inferred relationships involving `DELETE()` (e.g. with `requireTileAccess()` and `getPool()`) actually correct?**
  _`DELETE()` has 60 INFERRED edges - model-reasoned connections that need verification._