# Graph Report - RSM-Solution-Nexus  (2026-05-06)

## Corpus Check
- 734 files · ~601,222 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2822 nodes · 4576 edges · 76 communities detected
- Extraction: 68% EXTRACTED · 32% INFERRED · 0% AMBIGUOUS · INFERRED: 1449 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 30|Community 30]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 40|Community 40]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 45|Community 45]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 47|Community 47]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 54|Community 54]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 61|Community 61]]
- [[_COMMUNITY_Community 62|Community 62]]
- [[_COMMUNITY_Community 63|Community 63]]
- [[_COMMUNITY_Community 66|Community 66]]
- [[_COMMUNITY_Community 69|Community 69]]
- [[_COMMUNITY_Community 70|Community 70]]
- [[_COMMUNITY_Community 71|Community 71]]
- [[_COMMUNITY_Community 72|Community 72]]
- [[_COMMUNITY_Community 75|Community 75]]
- [[_COMMUNITY_Community 77|Community 77]]
- [[_COMMUNITY_Community 81|Community 81]]
- [[_COMMUNITY_Community 82|Community 82]]
- [[_COMMUNITY_Community 95|Community 95]]
- [[_COMMUNITY_Community 185|Community 185]]
- [[_COMMUNITY_Community 186|Community 186]]
- [[_COMMUNITY_Community 311|Community 311]]
- [[_COMMUNITY_Community 312|Community 312]]
- [[_COMMUNITY_Community 313|Community 313]]
- [[_COMMUNITY_Community 314|Community 314]]
- [[_COMMUNITY_Community 315|Community 315]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 328 edges
2. `getPool()` - 306 edges
3. `GET()` - 279 edges
4. `DELETE()` - 108 edges
5. `PATCH()` - 92 edges
6. `PUT()` - 52 edges
7. `AzureDevOpsService` - 35 edges
8. `processIssue()` - 30 edges
9. `indexContent()` - 28 edges
10. `getUserByEmail()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `GET()` --calls--> `addWeeksIso()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\resource-planner\lib\weeks.ts
- `GET()` --calls--> `weekRangeIso()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\resource-planner\lib\weeks.ts
- `POST()` --calls--> `createAgentGraph()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\agents\lib\langgraph-engine.ts
- `POST()` --calls--> `safeParse()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → shared\lib\mcp\handlers\get-profile.ts
- `toBuffer()` --calls--> `main()`  [INFERRED]
  app\api\knowledge-base\service.ts → scripts\generate-starter-templates.ts

## Hyperedges (group relationships)
- **Single-provider AI consolidation (GDPR + EU data residency)** —  [EXTRACTED 1.00]
- **Dev Board automated agent workflow (analyze â†’ code â†’ review â†’ test â†’ deploy)** —  [EXTRACTED 1.00]
- **Customer-scoped knowledge with federated chat + MCP exposure** —  [INFERRED 0.85]
- **Shared Projects Table â€” Projektplaner â†” Resource Planner** —  [EXTRACTED 1.00]
- **Feedback notification end-to-end flow** — feedback_issue_notifications_persist_on_create, feedback_issue_notifications_check_closed_endpoint, feedback_issue_notifications_send_mail, feedback_issue_notifications_notification_bell [EXTRACTED 1.00]
- **Swarm V3 Engine Pivot Flow** —  [EXTRACTED 1.00]
- **Doc-Generator RAG injection chain** — doc_rag_kundenhub_m3_picker, doc_rag_kundenhub_m3_doc_generator_route, doc_rag_kundenhub_m3_knowledge_source_rag, doc_rag_kundenhub_m3_used_sources_panel [EXTRACTED 1.00]
- **Tile-AI resolver pipeline** — tile_ai_settings_known_tiles, tile_ai_settings_db_layer, tile_ai_settings_resolver, tile_ai_settings_phase_c_rollout [EXTRACTED 1.00]
- **Knowledge Stack: Kunden-Hub + MCP + Transcripts** —  [INFERRED 0.85]

## Communities

### Community 0 - "Community 0"
Cohesion: 0.01
Nodes (148): requireAdmin(), fail(), ok(), computeNextRun(), validateCron(), canAccessCustomer(), loadCustomerAccess(), requireCustomerAccess() (+140 more)

### Community 1 - "Community 1"
Cohesion: 0.01
Nodes (166): del(), delGroup(), patchHours(), submit(), loadOverview(), AzureDevOpsService, walk(), handleCancel() (+158 more)

### Community 2 - "Community 2"
Cohesion: 0.01
Nodes (236): canDeleteLead(), canEditLead(), canSeeLead(), computeOverbookings(), computeWeeklyUsage(), createAssignment(), deleteAllocation(), deleteAssignmentGroup() (+228 more)

### Community 3 - "Community 3"
Cohesion: 0.03
Nodes (73): askHandler(), writeAuditLog(), withAudit(), fetchAllCostData(), fetchMonthlyTrend(), fetchMtdByDimension(), fetchMtdByResourceGroupWithServices(), fetchPreviousMonthByService() (+65 more)

### Community 4 - "Community 4"
Cohesion: 0.03
Nodes (86): AI-Service Cleanup (remove OpenAI/Z.ai/Anthropic paths), DevOps & Project Module, claude-code-service.ts Deletion, Dev Board Worker Foundry-Umbau Open Question, GPT-5.4 Foundry with gpt-4o fallback, Epicâ†’Featureâ†’Requirementâ†’Taskâ†’Test Case Hierarchy, streamProposal API + Stream UI, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+78 more)

### Community 5 - "Community 5"
Cohesion: 0.04
Nodes (62): buildResultSummaryV3(), evaluateCondition(), findReadyNodes(), formatRuntime(), initializeFlowState(), isSwarmPaused(), notifySwarmDone(), processCompletedNode() (+54 more)

### Community 6 - "Community 6"
Cohesion: 0.03
Nodes (74): Agent Factory (Workflow Builder), Agent Squad (7 Agents), AL-App Factory Feature, Dev Board Kanban, Inconsistent language (DE labels + EN code), Knowledge Base (RAG), RSM Solution Nexus â€” App Analysis, Settings Page (5 Areas) (+66 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (55): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+47 more)

### Community 8 - "Community 8"
Cohesion: 0.03
Nodes (66): ADO Custom WIT 'Decision', ADO Inherited Process (RSM Projektplaner), ADO Custom WIT 'Risk' (P/I/Mitigation), Azure Storage Account (rsmnxsstgprd / rsmnxsstgstg), Azure Blob Storage with Managed Identity, Azure Blob Audit Storage, shared/lib/services/blob-storage.ts, Cut-Off Monday Read-Only Rule (+58 more)

### Community 9 - "Community 9"
Cohesion: 0.04
Nodes (39): requireCustomerIndices(), handlePush(), handleAddSkill(), handleLabelChange(), handleRemoveSkill(), handleToggleTool(), update(), updateConfig() (+31 more)

### Community 10 - "Community 10"
Cohesion: 0.05
Nodes (61): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+53 more)

### Community 11 - "Community 11"
Cohesion: 0.04
Nodes (63): TranscriptDetail component, TranscriptsOverview, Doc-RAG Kundenhub M2 Plan, /de/knowledge/transcripts subpage, TranscriptCard list-row component, transcripts-api.ts client wrapper, TranscriptUploadDialog component, KnowledgeSourceChips (+55 more)

### Community 12 - "Community 12"
Cohesion: 0.07
Nodes (50): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+42 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (39): renderAmpelDot(), formatWeekOption(), weekFromClientX(), buildCoverLogo(), buildCoverMosaic(), buildPptx(), buildSlide10Disclaimer(), buildSlide1Cover() (+31 more)

### Community 14 - "Community 14"
Cohesion: 0.08
Nodes (40): client(), deleteBlob(), getDownloadUrl(), uploadBuffer(), adaptDecisionForPpt(), adaptRiskForPpt(), adoUrl(), categorize() (+32 more)

### Community 15 - "Community 15"
Cohesion: 0.06
Nodes (18): addContact(), removeContact(), saveContact(), remove(), toggleEnabled(), triggerSync(), load(), extractExcelText() (+10 more)

### Community 16 - "Community 16"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 17 - "Community 17"
Cohesion: 0.08
Nodes (20): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), remove(), copyPngToClipboard() (+12 more)

### Community 18 - "Community 18"
Cohesion: 0.08
Nodes (21): AICodingAgent, buildAzureModel(), generateCompletion(), generateCompletionWithTools(), getAIModel(), getVercelAIModel(), deepResearchLead(), normalize() (+13 more)

### Community 19 - "Community 19"
Cohesion: 0.07
Nodes (31): Auto Customer-Profile Generation, Auto-Summary Chunk with Score Boost, Azure Foundry Structured JSON Extraction, Removal of Claude/Z.ai/OpenAI-direct Providers, Customers Table + Per-Customer Index, Doc-RAG Kundenhub Transcript M1 Plan, enrichCompany Helper, EU Data Boundary Compliance Rationale (+23 more)

### Community 20 - "Community 20"
Cohesion: 0.09
Nodes (13): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), handleDevelopApp(), handleSendMessage() (+5 more)

### Community 21 - "Community 21"
Cohesion: 0.08
Nodes (28): Admin Feedback-Worker Subpage, Anthropic API Token Blocker, Azure VM dev-board-worker, Claude Code CLI, feedback-worker.service, GitHub Token Blocker, Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+20 more)

### Community 22 - "Community 22"
Cohesion: 0.07
Nodes (28): Admin-only access (requireAdmin + client guard), app/api/azure-costs/route.ts, App Service Configuration, App Service rsm-nxs-prd-8r2, App Service rsm-nxs-stg-4q7, az login + az account set, az role assignment create, az webapp identity assign (+20 more)

### Community 23 - "Community 23"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 24 - "Community 24"
Cohesion: 0.1
Nodes (10): CustomerHubDetail(), DevOpsDashboard(), AdminHubPage(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle() (+2 more)

### Community 25 - "Community 25"
Cohesion: 0.19
Nodes (13): extractDocxText(), classifyByMime(), collectWorkItemAttachments(), extractFromHtml(), extractRelations(), guessNameFromUrl(), isDevOpsAttachmentUrl(), parsePdfToText() (+5 more)

### Community 26 - "Community 26"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 27 - "Community 27"
Cohesion: 0.24
Nodes (10): analyzeWorkItemWithClaude(), buildAnalysisPrompt(), fallbackAnalysis(), formatMsLearnContext(), searchAndFormatMsLearn(), searchMsLearn(), formatRagContext(), getOpenAIClient() (+2 more)

### Community 28 - "Community 28"
Cohesion: 0.18
Nodes (4): handleSend(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 29 - "Community 29"
Cohesion: 0.25
Nodes (7): createNewChat(), createSession(), deleteSession(), handleAgentChange(), handleSendMessage(), scrollToBottom(), updateSessionMessages()

### Community 30 - "Community 30"
Cohesion: 0.2
Nodes (1): handlePauseResume()

### Community 32 - "Community 32"
Cohesion: 0.25
Nodes (2): AgentMetrics, TelemetryService

### Community 33 - "Community 33"
Cohesion: 0.22
Nodes (9): Circuit Breaker and Self-Loop Guard, Claude Code CLI bypassPermissions Mode, ConsoleBufferProvider Ringbuffer, Feedback Auto-Fix Runner M1 Plan, Feedback Dialog Bug/Feature Tabs, Feedback Widget Spec, FeedbackWorkerJobs and FeedbackWorkerEvents Tables, Feedback Worker systemd Service (+1 more)

### Community 34 - "Community 34"
Cohesion: 0.22
Nodes (9): A2A Communication via Channels + Direct Messaging, ACI-Sandboxed Code Execution, Agent Roles + Skills + Visual Canvas, Git-Based Swarm Output Storage, Flow-Graph Engine V3, Lead Coordinator with Recursive Spawning, Swarm V2 Redesign Spec, Hard-Cut Removal of V1 Phase Wrappers (+1 more)

### Community 35 - "Community 35"
Cohesion: 0.39
Nodes (9): Direct-launch from team library page.tsx, getTeamTemplates helper, Trap: is_system encoded as user_id IS NULL, Swarm V3 M2a Team-Templates Library Plan, TeamLibrary parent component, TeamLibraryCard component, TeamLibraryDetailDrawer, TemplatePickerModal wired to TeamLibrary (+1 more)

### Community 37 - "Community 37"
Cohesion: 0.46
Nodes (7): confirmTarget(), ensureTrackingTable(), getAppliedMigrations(), main(), pickDatabase(), recordApplied(), splitBatches()

### Community 38 - "Community 38"
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 39 - "Community 39"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 40 - "Community 40"
Cohesion: 0.33
Nodes (4): TemplateConfigBlock(), escapeHtml(), renderDescription(), renderTitle()

### Community 41 - "Community 41"
Cohesion: 0.38
Nodes (4): setTab(), detectSourceType(), handleSubmit(), reset()

### Community 42 - "Community 42"
Cohesion: 0.4
Nodes (2): handleLaunch(), handlePickTemplate()

### Community 43 - "Community 43"
Cohesion: 0.47
Nodes (3): addField(), removeField(), updateGroup()

### Community 44 - "Community 44"
Cohesion: 0.33
Nodes (1): formatMoney()

### Community 45 - "Community 45"
Cohesion: 0.33
Nodes (3): detectColumnMapping(), handlePreview(), onCsvParsed()

### Community 46 - "Community 46"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 47 - "Community 47"
Cohesion: 0.33
Nodes (3): authenticateAndBuildContext(), AuthError, getAllowedCustomerSlugs()

### Community 48 - "Community 48"
Cohesion: 0.4
Nodes (2): DevOpsService, getAzDevConnection()

### Community 49 - "Community 49"
Cohesion: 0.33
Nodes (6): Admin-Managed Template Library, Diagram Generator Spec, Doc Generator Canvas Spec, Mermaid Chat-Driven Iteration, Mermaid Export PNG 2x / SVG / Clipboard, Pixel-Perfect .docx Template Export

### Community 50 - "Community 50"
Cohesion: 0.33
Nodes (6): Blueprint idRegistry, Migration 026 AlFactorySessions, Milestone Persistence, Milestone Reliability + Tests, Milestone UX-Polish, AL App Factory Rund Machen Design

### Community 51 - "Community 51"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 52 - "Community 52"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 53 - "Community 53"
Cohesion: 0.4
Nodes (5): Submit creates GHE issue with screenshot, Plan: Feedback Widget, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 54 - "Community 54"
Cohesion: 0.4
Nodes (5): Plan: Doc Generator M1 Foundation, VARBINARY(MAX) vs Blob Storage MVP Rationale, docxtemplater placeholder auto-detection, Admin-managed Word template library (.docx), Rationale: VARBINARY(MAX) over Blob for templates

### Community 56 - "Community 56"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 57 - "Community 57"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 59 - "Community 59"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 61 - "Community 61"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 62 - "Community 62"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 63 - "Community 63"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 66 - "Community 66"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 69 - "Community 69"
Cohesion: 0.5
Nodes (4): Reuse webSearchTool + generateCompletion Rationale, INT user_id (not NVARCHAR) Rationale, Leads Tile M1 Base CRM Plan, Leads Tile M2 Enrichment Plan

### Community 70 - "Community 70"
Cohesion: 0.5
Nodes (4): DevOps From Document Plan, Multi-File Extractor (PDF/DOCX/PPTX/MD/Image), streamObject + Zod Schema Workflow, Work Item Hierarchy (Epicâ†’Featureâ†’Requirementâ†’Taskâ†’TestCase)

### Community 71 - "Community 71"
Cohesion: 0.5
Nodes (4): usePageTitle Hook, Plural URL Convention, Consistent Top-Bar Design, TopBar Component

### Community 72 - "Community 72"
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 75 - "Community 75"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 77 - "Community 77"
Cohesion: 1.0
Nodes (2): computeForecast(), ForecastCard()

### Community 81 - "Community 81"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 82 - "Community 82"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 95 - "Community 95"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 185 - "Community 185"
Cohesion: 1.0
Nodes (2): Resource Planner Plan, Stub-Mode Before Migration 024 Rationale

### Community 186 - "Community 186"
Cohesion: 1.0
Nodes (2): AL-App Factory Restructure Spec, Feature Directory Naming Convention

### Community 311 - "Community 311"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

### Community 312 - "Community 312"
Cohesion: 1.0
Nodes (1): Hardcoded user-1 in agents/sessions

### Community 313 - "Community 313"
Cohesion: 1.0
Nodes (1): No test suite exists

### Community 314 - "Community 314"
Cohesion: 1.0
Nodes (1): README â€” Next.js bootstrap notes

### Community 315 - "Community 315"
Cohesion: 1.0
Nodes (1): MeetingTranscript type

## Knowledge Gaps
- **246 isolated node(s):** `i18n routing (de default, en supported)`, `LanguageSwitcher Component`, `App Directory Refactor to [locale]/`, `Next.js Bootstrap README`, `Staging App Service (rsm-nxs-stg-4q7)` (+241 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 30`** (10 nodes): `swarm-dashboard-v2.tsx`, `detailAgentId()`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`, `mapAgentsV2toV1()`, `mapMessagesV2toV1()`, `mapRoleColorToV1Role()`, `mapTasksV2toV1()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 32`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 39`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 42`** (6 nodes): `page.tsx`, `handleBack()`, `handleLaunch()`, `handleNewSwarm()`, `handleOpenSwarm()`, `handlePickTemplate()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 44`** (6 nodes): `format.ts`, `colorFor()`, `formatDateTime()`, `formatMoney()`, `formatMonth()`, `topNWithRest()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 48`** (6 nodes): `DevOpsService`, `.constructor()`, `.createWorkItem()`, `.getWorkItem()`, `getAzDevConnection()`, `devops-service.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 51`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 56`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 57`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 59`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 61`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 62`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 63`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 72`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 75`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 77`** (3 nodes): `forecast-card.tsx`, `computeForecast()`, `ForecastCard()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 81`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 82`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 185`** (2 nodes): `Resource Planner Plan`, `Stub-Mode Before Migration 024 Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 186`** (2 nodes): `AL-App Factory Restructure Spec`, `Feature Directory Naming Convention`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 311`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 312`** (1 nodes): `Hardcoded user-1 in agents/sessions`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 313`** (1 nodes): `No test suite exists`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 314`** (1 nodes): `README â€” Next.js bootstrap notes`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 315`** (1 nodes): `MeetingTranscript type`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 5`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 13`, `Community 14`, `Community 16`, `Community 17`, `Community 18`, `Community 48`, `Community 25`, `Community 27`?**
  _High betweenness centrality (0.263) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 5`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 14`, `Community 15`, `Community 16`, `Community 27`?**
  _High betweenness centrality (0.087) - this node is a cross-community bridge._
- **Are the 193 inferred relationships involving `POST()` (e.g. with `requireTileAccess()` and `createAgentGraph()`) actually correct?**
  _`POST()` has 193 INFERRED edges - model-reasoned connections that need verification._
- **Are the 299 inferred relationships involving `getPool()` (e.g. with `clear()` and `GET()`) actually correct?**
  _`getPool()` has 299 INFERRED edges - model-reasoned connections that need verification._
- **Are the 137 inferred relationships involving `GET()` (e.g. with `requireAdmin()` and `getAllTileAiSettings()`) actually correct?**
  _`GET()` has 137 INFERRED edges - model-reasoned connections that need verification._
- **Are the 60 inferred relationships involving `DELETE()` (e.g. with `requireAdmin()` and `isKnownTileKey()`) actually correct?**
  _`DELETE()` has 60 INFERRED edges - model-reasoned connections that need verification._
- **Are the 56 inferred relationships involving `PATCH()` (e.g. with `requireTileAccess()` and `getUserByEmail()`) actually correct?**
  _`PATCH()` has 56 INFERRED edges - model-reasoned connections that need verification._