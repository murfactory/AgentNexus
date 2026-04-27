# Graph Report - RSM-Solution-Nexus  (2026-04-27)

## Corpus Check
- 600 files · ~451,915 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2095 nodes · 3529 edges · 58 communities detected
- Extraction: 66% EXTRACTED · 34% INFERRED · 0% AMBIGUOUS · INFERRED: 1210 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 26|Community 26]]
- [[_COMMUNITY_Community 27|Community 27]]
- [[_COMMUNITY_Community 28|Community 28]]
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 45|Community 45]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 54|Community 54]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 62|Community 62]]
- [[_COMMUNITY_Community 63|Community 63]]
- [[_COMMUNITY_Community 70|Community 70]]
- [[_COMMUNITY_Community 72|Community 72]]
- [[_COMMUNITY_Community 143|Community 143]]
- [[_COMMUNITY_Community 247|Community 247]]
- [[_COMMUNITY_Community 248|Community 248]]
- [[_COMMUNITY_Community 249|Community 249]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 271 edges
2. `getPool()` - 249 edges
3. `GET()` - 234 edges
4. `DELETE()` - 97 edges
5. `PATCH()` - 73 edges
6. `PUT()` - 38 edges
7. `AzureDevOpsService` - 34 edges
8. `processIssue()` - 30 edges
9. `indexContent()` - 27 edges
10. `getUserByEmail()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `POST()` --calls--> `createAgentGraph()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\agents\lib\langgraph-engine.ts
- `POST()` --calls--> `safeParse()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → shared\lib\mcp\handlers\get-profile.ts
- `toBuffer()` --calls--> `main()`  [INFERRED]
  app\api\knowledge-base\service.ts → scripts\generate-starter-templates.ts
- `createSession()` --calls--> `getPool()`  [INFERRED]
  features\al-app-factory\lib\sessions.server.ts → shared\lib\db\sql-client.ts
- `getMessages()` --calls--> `getPool()`  [INFERRED]
  features\al-app-factory\lib\sessions.server.ts → shared\lib\db\sql-client.ts

## Hyperedges (group relationships)
- **AI Provider Consolidation onto Azure Foundry** — foundry_migration, foundry_gpt54, foundry_embedding, foundry_external_providers_remove, devops_from_doc [EXTRACTED 0.95]
- **AI-Driven Kanban Lifecycle (Analysis -> Coding -> Review -> Test)** — dev_board_lifecycle, dev_board_clarity_score_rationale, dev_board_optimizing_dialog_rationale, dev_board_envs_separation [EXTRACTED 0.90]
- **Customer Knowledge Federation (Hub + MCP + SharePoint)** — plan_kunden_hub, plan_mcp_server, sharepoint_connector, mcp_client_setup, plan_kunden_hub_federated_search [INFERRED 0.85]
- **Shared Projects Schema (cross-feature reads)** — plan_projektplaner_projects_table, spec_projektplaner_2026_04_23, spec_resource_planner_2026_04_22, spec_resource_planner_allocations, spec_projektplaner_shared_planner_lib [EXTRACTED 0.95]
- **Azure VM Worker Infrastructure** — readme_dev_board_worker, readme_feedback_worker, spec_feedback_auto_fix_runner_2026_04_22, todo_dev_board_worker [EXTRACTED 0.90]
- **Azure Foundry Migration Consolidation** — plan_foundry_migration_2026_04_27, plan_foundry_ai_service_cleanup, plan_devops_claude_sonnet_46_foundry, plan_foundry_dev_board_worker_pause [INFERRED 0.85]

## Communities

### Community 0 - "Community 0"
Cohesion: 0.01
Nodes (113): requireAdmin(), fail(), ok(), canAccessCustomer(), loadCustomerAccess(), requireCustomerAccess(), getCustomerSource(), listCustomers() (+105 more)

### Community 1 - "Community 1"
Cohesion: 0.01
Nodes (150): del(), delGroup(), patchDays(), submit(), AzureDevOpsService, walk(), handleCancel(), loadEvents() (+142 more)

### Community 2 - "Community 2"
Cohesion: 0.02
Nodes (186): computeOverbookings(), createAssignment(), deleteAllocation(), deleteAssignmentGroup(), getAllocation(), getAssignmentGroupHeader(), listAllocations(), mapRow() (+178 more)

### Community 3 - "Community 3"
Cohesion: 0.03
Nodes (48): askHandler(), writeAuditLog(), withAudit(), escapeOData(), requireCustomerIndices(), collectContext(), handleSubmit(), validate() (+40 more)

### Community 4 - "Community 4"
Cohesion: 0.05
Nodes (66): buildSystemPrompt(), buildUserPrompt(), loadChannelContext(), parseSupervisorResult(), resolveRole(), resolveSkills(), runAgentNode(), runSingleAgent() (+58 more)

### Community 5 - "Community 5"
Cohesion: 0.04
Nodes (57): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+49 more)

### Community 6 - "Community 6"
Cohesion: 0.06
Nodes (53): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+45 more)

### Community 7 - "Community 7"
Cohesion: 0.03
Nodes (64): Agent Factory (Workflow Builder), Agent Squad (7 Agents), AL-App Factory Feature, Dev Board Kanban, DevOps & Project Module, Knowledge Base RAG, RSM Solution Nexus App Overview, Browser Test Plans for AI (+56 more)

### Community 8 - "Community 8"
Cohesion: 0.07
Nodes (27): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+19 more)

### Community 9 - "Community 9"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 10 - "Community 10"
Cohesion: 0.08
Nodes (27): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), copyPngToClipboard(), downloadMmd() (+19 more)

### Community 11 - "Community 11"
Cohesion: 0.08
Nodes (20): handleGenerate(), loadProjects(), loadWorkItems(), resize(), formatWeekOption(), weekFromClientX(), generatePptx(), exportPpt() (+12 more)

### Community 12 - "Community 12"
Cohesion: 0.1
Nodes (26): main(), raw(), buildResultSummary(), createAgentsFromFlow(), evaluateCondition(), findReadyNodes(), formatRuntime(), initializeFlowState() (+18 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (16): createAgentGraph(), dynamicAgentNode(), executeToolCalls(), isValidAgent(), resolveAgent(), LocaleLayout(), SessionPage(), getToolsForAgent() (+8 more)

### Community 14 - "Community 14"
Cohesion: 0.13
Nodes (23): canDeleteLead(), canEditLead(), canSeeLead(), createContact(), deleteContact(), listContacts(), requireLeadAccess(), rowToContact() (+15 more)

### Community 15 - "Community 15"
Cohesion: 0.09
Nodes (13): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), handleDevelopApp(), handleSendMessage() (+5 more)

### Community 16 - "Community 16"
Cohesion: 0.12
Nodes (18): addLog(), confirmDelete(), createNewChat(), createSession(), deleteSession(), fetchCost(), fetchFiles(), fetchIndices() (+10 more)

### Community 17 - "Community 17"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 18 - "Community 18"
Cohesion: 0.12
Nodes (20): buildClaudePrompt(), buildReviewPrompt(), createPullRequest(), runAutomation(), runClaudeCode(), runGit(), analyzeWorkItemWithClaude(), buildAnalysisPrompt() (+12 more)

### Community 19 - "Community 19"
Cohesion: 0.1
Nodes (21): Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image), DevOps from Document Implementation Plan, Vercel AI SDK streamObject + Zod Proposal Schema, AI-Service Cleanup (Phase 2), Dev Board Worker Pause/Refactor (Phase 7), Foundry Migration Plan (GPT-5.4 only), Rationale: EU Data Boundary Compliance (+13 more)

### Community 20 - "Community 20"
Cohesion: 0.11
Nodes (19): Migration 017 Azure Search indexed_at Field, Kunden-Hub Design Spec V1, Auto-Profile Generation via Claude, Customers Table (Migration 015), nexus-patterns-global Federated Index, Deep Research via Swarm V2 Flow, AI Enrichment via Web-Search, Leads Tile Design Spec (+11 more)

### Community 21 - "Community 21"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 22 - "Community 22"
Cohesion: 0.14
Nodes (7): CustomerHubDetail(), DevOpsDashboard(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle()

### Community 23 - "Community 23"
Cohesion: 0.18
Nodes (4): handleSend(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 24 - "Community 24"
Cohesion: 0.36
Nodes (11): buildCodeReview(), buildDocWriting(), buildFullTeam(), buildNodeData(), buildPresetFlow(), buildResearch(), buildStandard(), buildStandardWorkflow() (+3 more)

### Community 26 - "Community 26"
Cohesion: 0.36
Nodes (8): createDecision(), deleteDecision(), getDecision(), listDecisions(), mapRow(), toIsoDate(), toIsoDateTime(), updateDecision()

### Community 27 - "Community 27"
Cohesion: 0.22
Nodes (1): handlePauseResume()

### Community 28 - "Community 28"
Cohesion: 0.25
Nodes (2): AgentMetrics, TelemetryService

### Community 30 - "Community 30"
Cohesion: 0.43
Nodes (7): getStatus(), listStatusHistory(), mapRow(), parseBullets(), toIsoDate(), toIsoDateTime(), upsertStatus()

### Community 31 - "Community 31"
Cohesion: 0.46
Nodes (7): confirmTarget(), ensureTrackingTable(), getAppliedMigrations(), main(), pickDatabase(), recordApplied(), splitBatches()

### Community 32 - "Community 32"
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 33 - "Community 33"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 34 - "Community 34"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 35 - "Community 35"
Cohesion: 0.4
Nodes (2): DevOpsService, getAzDevConnection()

### Community 36 - "Community 36"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 37 - "Community 37"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 38 - "Community 38"
Cohesion: 0.4
Nodes (1): handlePauseResume()

### Community 40 - "Community 40"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 41 - "Community 41"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 43 - "Community 43"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 44 - "Community 44"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 45 - "Community 45"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 46 - "Community 46"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 48 - "Community 48"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 51 - "Community 51"
Cohesion: 0.5
Nodes (1): LogicAppsClient

### Community 52 - "Community 52"
Cohesion: 0.67
Nodes (1): FeedbackCollector

### Community 53 - "Community 53"
Cohesion: 0.5
Nodes (4): Feedback Widget Implementation Plan, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 54 - "Community 54"
Cohesion: 0.5
Nodes (4): Reuse webSearchTool + generateCompletion Rationale, INT user_id (not NVARCHAR) Rationale, Leads Tile M1 Base CRM Plan, Leads Tile M2 Enrichment Plan

### Community 55 - "Community 55"
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 58 - "Community 58"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 62 - "Community 62"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 63 - "Community 63"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 70 - "Community 70"
Cohesion: 1.0
Nodes (2): hasPermission(), requirePermission()

### Community 72 - "Community 72"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 143 - "Community 143"
Cohesion: 1.0
Nodes (2): Doc Generator M1 Foundation Plan, VARBINARY(MAX) vs Blob Storage MVP Rationale

### Community 247 - "Community 247"
Cohesion: 1.0
Nodes (1): Settings Page

### Community 248 - "Community 248"
Cohesion: 1.0
Nodes (1): Improvement Suggestions (40 items)

### Community 249 - "Community 249"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

## Knowledge Gaps
- **77 isolated node(s):** `Agent Squad (7 Agents)`, `Settings Page`, `Improvement Suggestions (40 items)`, `i18n/routing.ts Configuration`, `LanguageSwitcher Component` (+72 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 27`** (9 nodes): `swarm-dashboard-v2.tsx`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`, `mapAgentsV2toV1()`, `mapMessagesV2toV1()`, `mapRoleColorToV1Role()`, `mapTasksV2toV1()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 28`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 33`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 35`** (6 nodes): `DevOpsService`, `.constructor()`, `.createWorkItem()`, `.getWorkItem()`, `getAzDevConnection()`, `devops-service.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 36`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 38`** (5 nodes): `swarm-dashboard.tsx`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 40`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 41`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 43`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 44`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 45`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 46`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 51`** (4 nodes): `LogicAppsClient`, `.constructor()`, `.triggerWorkflow()`, `logic-apps-client.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 52`** (4 nodes): `FeedbackCollector`, `.storeCorrection()`, `.submitFeedback()`, `feedback-collector.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 55`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 58`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 62`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 63`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 70`** (3 nodes): `hasPermission()`, `requirePermission()`, `rbac.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 143`** (2 nodes): `Doc Generator M1 Foundation Plan`, `VARBINARY(MAX) vs Blob Storage MVP Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 247`** (1 nodes): `Settings Page`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 248`** (1 nodes): `Improvement Suggestions (40 items)`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 249`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 35`, `Community 8`, `Community 9`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 18`, `Community 51`, `Community 52`, `Community 26`, `Community 30`?**
  _High betweenness centrality (0.289) - this node is a cross-community bridge._
- **Why does `getPool()` connect `Community 2` to `Community 0`, `Community 1`, `Community 3`, `Community 4`, `Community 5`, `Community 37`, `Community 8`, `Community 10`, `Community 12`, `Community 13`, `Community 14`, `Community 18`, `Community 26`, `Community 30`?**
  _High betweenness centrality (0.106) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 6`, `Community 9`, `Community 10`, `Community 12`, `Community 13`, `Community 14`, `Community 18`, `Community 26`, `Community 30`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Are the 158 inferred relationships involving `POST()` (e.g. with `requireTileAccess()` and `createAgentGraph()`) actually correct?**
  _`POST()` has 158 INFERRED edges - model-reasoned connections that need verification._
- **Are the 242 inferred relationships involving `getPool()` (e.g. with `GET()` and `POST()`) actually correct?**
  _`getPool()` has 242 INFERRED edges - model-reasoned connections that need verification._
- **Are the 117 inferred relationships involving `GET()` (e.g. with `requireTileAccess()` and `getPool()`) actually correct?**
  _`GET()` has 117 INFERRED edges - model-reasoned connections that need verification._
- **Are the 56 inferred relationships involving `DELETE()` (e.g. with `requireTileAccess()` and `getPool()`) actually correct?**
  _`DELETE()` has 56 INFERRED edges - model-reasoned connections that need verification._