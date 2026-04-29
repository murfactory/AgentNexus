# Graph Report - RSM-Solution-Nexus  (2026-04-29)

## Corpus Check
- 685 files · ~555,435 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2677 nodes · 4321 edges · 75 communities detected
- Extraction: 69% EXTRACTED · 31% INFERRED · 0% AMBIGUOUS · INFERRED: 1355 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 31|Community 31]]
- [[_COMMUNITY_Community 32|Community 32]]
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
- [[_COMMUNITY_Community 37|Community 37]]
- [[_COMMUNITY_Community 38|Community 38]]
- [[_COMMUNITY_Community 39|Community 39]]
- [[_COMMUNITY_Community 41|Community 41]]
- [[_COMMUNITY_Community 42|Community 42]]
- [[_COMMUNITY_Community 43|Community 43]]
- [[_COMMUNITY_Community 44|Community 44]]
- [[_COMMUNITY_Community 46|Community 46]]
- [[_COMMUNITY_Community 47|Community 47]]
- [[_COMMUNITY_Community 48|Community 48]]
- [[_COMMUNITY_Community 49|Community 49]]
- [[_COMMUNITY_Community 50|Community 50]]
- [[_COMMUNITY_Community 51|Community 51]]
- [[_COMMUNITY_Community 52|Community 52]]
- [[_COMMUNITY_Community 53|Community 53]]
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 60|Community 60]]
- [[_COMMUNITY_Community 61|Community 61]]
- [[_COMMUNITY_Community 62|Community 62]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 68|Community 68]]
- [[_COMMUNITY_Community 69|Community 69]]
- [[_COMMUNITY_Community 70|Community 70]]
- [[_COMMUNITY_Community 71|Community 71]]
- [[_COMMUNITY_Community 74|Community 74]]
- [[_COMMUNITY_Community 78|Community 78]]
- [[_COMMUNITY_Community 79|Community 79]]
- [[_COMMUNITY_Community 90|Community 90]]
- [[_COMMUNITY_Community 91|Community 91]]
- [[_COMMUNITY_Community 93|Community 93]]
- [[_COMMUNITY_Community 180|Community 180]]
- [[_COMMUNITY_Community 181|Community 181]]
- [[_COMMUNITY_Community 299|Community 299]]
- [[_COMMUNITY_Community 300|Community 300]]
- [[_COMMUNITY_Community 301|Community 301]]
- [[_COMMUNITY_Community 302|Community 302]]
- [[_COMMUNITY_Community 303|Community 303]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 297 edges
2. `getPool()` - 284 edges
3. `GET()` - 265 edges
4. `DELETE()` - 104 edges
5. `PATCH()` - 85 edges
6. `PUT()` - 50 edges
7. `AzureDevOpsService` - 34 edges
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
- `safeParse()` --calls--> `POST()`  [INFERRED]
  shared\lib\mcp\handlers\get-profile.ts → app\api\workspace\work-packages\route.ts
- `main()` --calls--> `toBuffer()`  [INFERRED]
  scripts\generate-starter-templates.ts → app\api\knowledge-base\service.ts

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
Nodes (112): requireAdmin(), fail(), ok(), authenticateAndBuildContext(), AuthError, canAccessCustomer(), loadCustomerAccess(), requireCustomerAccess() (+104 more)

### Community 1 - "Community 1"
Cohesion: 0.01
Nodes (154): del(), delGroup(), patchHours(), submit(), loadOverview(), AzureDevOpsService, walk(), handleCancel() (+146 more)

### Community 2 - "Community 2"
Cohesion: 0.02
Nodes (200): computeOverbookings(), computeWeeklyUsage(), createAssignment(), deleteAllocation(), deleteAssignmentGroup(), getAllocation(), getAssignmentGroupHeader(), listAllocations() (+192 more)

### Community 3 - "Community 3"
Cohesion: 0.03
Nodes (52): askHandler(), writeAuditLog(), withAudit(), CacheLayer, escapeOData(), collectContext(), decodeSourcesHeader(), send() (+44 more)

### Community 4 - "Community 4"
Cohesion: 0.03
Nodes (86): AI-Service Cleanup (remove OpenAI/Z.ai/Anthropic paths), DevOps & Project Module, claude-code-service.ts Deletion, Dev Board Worker Foundry-Umbau Open Question, GPT-5.4 Foundry with gpt-4o fallback, Epicâ†’Featureâ†’Requirementâ†’Taskâ†’Test Case Hierarchy, streamProposal API + Stream UI, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+78 more)

### Community 5 - "Community 5"
Cohesion: 0.03
Nodes (74): Agent Factory (Workflow Builder), Agent Squad (7 Agents), AL-App Factory Feature, Dev Board Kanban, Inconsistent language (DE labels + EN code), Knowledge Base (RAG), RSM Solution Nexus â€” App Analysis, Settings Page (5 Areas) (+66 more)

### Community 6 - "Community 6"
Cohesion: 0.05
Nodes (53): buildResultSummaryV3(), createAgentsFromFlowV3(), evaluateCondition(), findReadyNodes(), formatRuntime(), initializeFlowState(), isSwarmPaused(), notifySwarmDone() (+45 more)

### Community 7 - "Community 7"
Cohesion: 0.03
Nodes (66): ADO Custom WIT 'Decision', ADO Inherited Process (RSM Projektplaner), ADO Custom WIT 'Risk' (P/I/Mitigation), Azure Storage Account (rsmnxsstgprd / rsmnxsstgstg), Azure Blob Storage with Managed Identity, Azure Blob Audit Storage, shared/lib/services/blob-storage.ts, Cut-Off Monday Read-Only Rule (+58 more)

### Community 8 - "Community 8"
Cohesion: 0.05
Nodes (51): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+43 more)

### Community 9 - "Community 9"
Cohesion: 0.04
Nodes (63): TranscriptDetail component, TranscriptsOverview, Doc-RAG Kundenhub M2 Plan, /de/knowledge/transcripts subpage, TranscriptCard list-row component, transcripts-api.ts client wrapper, TranscriptUploadDialog component, KnowledgeSourceChips (+55 more)

### Community 10 - "Community 10"
Cohesion: 0.07
Nodes (50): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+42 more)

### Community 11 - "Community 11"
Cohesion: 0.05
Nodes (35): requireCustomerIndices(), getModelFor(), extractDocxText(), IndexManager, ensureIndex(), getClients(), main(), parseArgs() (+27 more)

### Community 12 - "Community 12"
Cohesion: 0.06
Nodes (51): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+43 more)

### Community 13 - "Community 13"
Cohesion: 0.05
Nodes (22): addContact(), removeContact(), saveContact(), remove(), toggleEnabled(), triggerSync(), load(), extractExcelText() (+14 more)

### Community 14 - "Community 14"
Cohesion: 0.11
Nodes (35): renderAmpelDot(), formatWeekOption(), weekFromClientX(), buildPptx(), buildSlide1Cover(), buildSlide2Timeline(), buildSlide3Status(), buildSlide4Bullets() (+27 more)

### Community 15 - "Community 15"
Cohesion: 0.08
Nodes (39): client(), deleteBlob(), getDownloadUrl(), uploadBuffer(), adaptDecisionForPpt(), adaptRiskForPpt(), adoUrl(), categorize() (+31 more)

### Community 16 - "Community 16"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 17 - "Community 17"
Cohesion: 0.08
Nodes (25): AICodingAgent, buildAzureModel(), generateCompletion(), generateCompletionWithTools(), getAIModel(), getVercelAIModel(), deepResearchLead(), normalize() (+17 more)

### Community 18 - "Community 18"
Cohesion: 0.08
Nodes (20): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), remove(), copyPngToClipboard() (+12 more)

### Community 19 - "Community 19"
Cohesion: 0.07
Nodes (31): Auto Customer-Profile Generation, Auto-Summary Chunk with Score Boost, Azure Foundry Structured JSON Extraction, Removal of Claude/Z.ai/OpenAI-direct Providers, Customers Table + Per-Customer Index, Doc-RAG Kundenhub Transcript M1 Plan, enrichCompany Helper, EU Data Boundary Compliance Rationale (+23 more)

### Community 20 - "Community 20"
Cohesion: 0.13
Nodes (23): canDeleteLead(), canEditLead(), canSeeLead(), createContact(), deleteContact(), listContacts(), requireLeadAccess(), rowToContact() (+15 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (13): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), handleDevelopApp(), handleSendMessage() (+5 more)

### Community 22 - "Community 22"
Cohesion: 0.08
Nodes (28): Admin Feedback-Worker Subpage, Anthropic API Token Blocker, Azure VM dev-board-worker, Claude Code CLI, feedback-worker.service, GitHub Token Blocker, Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+20 more)

### Community 23 - "Community 23"
Cohesion: 0.07
Nodes (28): Admin-only access (requireAdmin + client guard), app/api/azure-costs/route.ts, App Service Configuration, App Service rsm-nxs-prd-8r2, App Service rsm-nxs-stg-4q7, az login + az account set, az role assignment create, az webapp identity assign (+20 more)

### Community 24 - "Community 24"
Cohesion: 0.1
Nodes (16): handleAddSkill(), handleLabelChange(), handleRemoveSkill(), handleToggleTool(), update(), updateConfig(), createMessageLeadTool(), createMessageUserTool() (+8 more)

### Community 25 - "Community 25"
Cohesion: 0.12
Nodes (20): buildClaudePrompt(), buildReviewPrompt(), createPullRequest(), runAutomation(), runClaudeCode(), runGit(), analyzeWorkItemWithClaude(), buildAnalysisPrompt() (+12 more)

### Community 26 - "Community 26"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 27 - "Community 27"
Cohesion: 0.1
Nodes (10): CustomerHubDetail(), DevOpsDashboard(), AdminHubPage(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle() (+2 more)

### Community 28 - "Community 28"
Cohesion: 0.15
Nodes (13): bumpNotifyAttempts(), insertFeedbackReport(), listOpenReports(), lookupUserIdByEmail(), markReportNotified(), buildFeedbackResolvedMail(), escape(), appUrl() (+5 more)

### Community 29 - "Community 29"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 30 - "Community 30"
Cohesion: 0.29
Nodes (12): fetchAllCostData(), fetchMonthlyTrend(), fetchMtdByDimension(), fetchPreviousMonthByService(), getCredential(), getSubscriptionId(), parseGroupedRows(), queryCostManagement() (+4 more)

### Community 31 - "Community 31"
Cohesion: 0.18
Nodes (4): handleSend(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 32 - "Community 32"
Cohesion: 0.25
Nodes (7): createNewChat(), createSession(), deleteSession(), handleAgentChange(), handleSendMessage(), scrollToBottom(), updateSessionMessages()

### Community 33 - "Community 33"
Cohesion: 0.2
Nodes (1): handlePauseResume()

### Community 35 - "Community 35"
Cohesion: 0.25
Nodes (2): AgentMetrics, TelemetryService

### Community 36 - "Community 36"
Cohesion: 0.22
Nodes (9): Circuit Breaker and Self-Loop Guard, Claude Code CLI bypassPermissions Mode, ConsoleBufferProvider Ringbuffer, Feedback Auto-Fix Runner M1 Plan, Feedback Dialog Bug/Feature Tabs, Feedback Widget Spec, FeedbackWorkerJobs and FeedbackWorkerEvents Tables, Feedback Worker systemd Service (+1 more)

### Community 37 - "Community 37"
Cohesion: 0.22
Nodes (9): A2A Communication via Channels + Direct Messaging, ACI-Sandboxed Code Execution, Agent Roles + Skills + Visual Canvas, Git-Based Swarm Output Storage, Flow-Graph Engine V3, Lead Coordinator with Recursive Spawning, Swarm V2 Redesign Spec, Hard-Cut Removal of V1 Phase Wrappers (+1 more)

### Community 38 - "Community 38"
Cohesion: 0.39
Nodes (9): Direct-launch from team library page.tsx, getTeamTemplates helper, Trap: is_system encoded as user_id IS NULL, Swarm V3 M2a Team-Templates Library Plan, TeamLibrary parent component, TeamLibraryCard component, TeamLibraryDetailDrawer, TemplatePickerModal wired to TeamLibrary (+1 more)

### Community 39 - "Community 39"
Cohesion: 0.25
Nodes (2): FeedbackCollector, LogicAppsClient

### Community 41 - "Community 41"
Cohesion: 0.46
Nodes (7): confirmTarget(), ensureTrackingTable(), getAppliedMigrations(), main(), pickDatabase(), recordApplied(), splitBatches()

### Community 42 - "Community 42"
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 43 - "Community 43"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 44 - "Community 44"
Cohesion: 0.38
Nodes (4): setTab(), detectSourceType(), handleSubmit(), reset()

### Community 46 - "Community 46"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 47 - "Community 47"
Cohesion: 0.4
Nodes (2): DevOpsService, getAzDevConnection()

### Community 48 - "Community 48"
Cohesion: 0.33
Nodes (6): Admin-Managed Template Library, Diagram Generator Spec, Doc Generator Canvas Spec, Mermaid Chat-Driven Iteration, Mermaid Export PNG 2x / SVG / Clipboard, Pixel-Perfect .docx Template Export

### Community 49 - "Community 49"
Cohesion: 0.33
Nodes (6): Blueprint idRegistry, Migration 026 AlFactorySessions, Milestone Persistence, Milestone Reliability + Tests, Milestone UX-Polish, AL App Factory Rund Machen Design

### Community 50 - "Community 50"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 51 - "Community 51"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 52 - "Community 52"
Cohesion: 0.4
Nodes (5): Plan: Doc Generator M1 Foundation, VARBINARY(MAX) vs Blob Storage MVP Rationale, docxtemplater placeholder auto-detection, Admin-managed Word template library (.docx), Rationale: VARBINARY(MAX) over Blob for templates

### Community 53 - "Community 53"
Cohesion: 0.4
Nodes (5): Submit creates GHE issue with screenshot, Plan: Feedback Widget, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 55 - "Community 55"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 56 - "Community 56"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 58 - "Community 58"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 60 - "Community 60"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 61 - "Community 61"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 62 - "Community 62"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 65 - "Community 65"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 68 - "Community 68"
Cohesion: 0.5
Nodes (4): Reuse webSearchTool + generateCompletion Rationale, INT user_id (not NVARCHAR) Rationale, Leads Tile M1 Base CRM Plan, Leads Tile M2 Enrichment Plan

### Community 69 - "Community 69"
Cohesion: 0.5
Nodes (4): DevOps From Document Plan, Multi-File Extractor (PDF/DOCX/PPTX/MD/Image), streamObject + Zod Schema Workflow, Work Item Hierarchy (Epicâ†’Featureâ†’Requirementâ†’Taskâ†’TestCase)

### Community 70 - "Community 70"
Cohesion: 0.5
Nodes (4): usePageTitle Hook, Plural URL Convention, Consistent Top-Bar Design, TopBar Component

### Community 71 - "Community 71"
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 74 - "Community 74"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 78 - "Community 78"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 79 - "Community 79"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 90 - "Community 90"
Cohesion: 0.67
Nodes (1): TileAiDisabledError

### Community 91 - "Community 91"
Cohesion: 1.0
Nodes (2): hasPermission(), requirePermission()

### Community 93 - "Community 93"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 180 - "Community 180"
Cohesion: 1.0
Nodes (2): Resource Planner Plan, Stub-Mode Before Migration 024 Rationale

### Community 181 - "Community 181"
Cohesion: 1.0
Nodes (2): AL-App Factory Restructure Spec, Feature Directory Naming Convention

### Community 299 - "Community 299"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

### Community 300 - "Community 300"
Cohesion: 1.0
Nodes (1): Hardcoded user-1 in agents/sessions

### Community 301 - "Community 301"
Cohesion: 1.0
Nodes (1): No test suite exists

### Community 302 - "Community 302"
Cohesion: 1.0
Nodes (1): README â€” Next.js bootstrap notes

### Community 303 - "Community 303"
Cohesion: 1.0
Nodes (1): MeetingTranscript type

## Knowledge Gaps
- **246 isolated node(s):** `i18n routing (de default, en supported)`, `LanguageSwitcher Component`, `App Directory Refactor to [locale]/`, `Next.js Bootstrap README`, `Staging App Service (rsm-nxs-stg-4q7)` (+241 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 33`** (10 nodes): `swarm-dashboard-v2.tsx`, `detailAgentId()`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`, `mapAgentsV2toV1()`, `mapMessagesV2toV1()`, `mapRoleColorToV1Role()`, `mapTasksV2toV1()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 35`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 39`** (8 nodes): `FeedbackCollector`, `.storeCorrection()`, `.submitFeedback()`, `LogicAppsClient`, `.constructor()`, `.triggerWorkflow()`, `logic-apps-client.ts`, `feedback-collector.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 43`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 47`** (6 nodes): `DevOpsService`, `.constructor()`, `.createWorkItem()`, `.getWorkItem()`, `getAzDevConnection()`, `devops-service.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 50`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 55`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 56`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 58`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 60`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 61`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 62`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 71`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 74`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 78`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 79`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 90`** (3 nodes): `TileAiDisabledError`, `.constructor()`, `errors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 91`** (3 nodes): `hasPermission()`, `requirePermission()`, `rbac.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 180`** (2 nodes): `Resource Planner Plan`, `Stub-Mode Before Migration 024 Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 181`** (2 nodes): `AL-App Factory Restructure Spec`, `Feature Directory Naming Convention`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 299`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 300`** (1 nodes): `Hardcoded user-1 in agents/sessions`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 301`** (1 nodes): `No test suite exists`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 302`** (1 nodes): `README â€” Next.js bootstrap notes`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 303`** (1 nodes): `MeetingTranscript type`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 6`, `Community 7`, `Community 8`, `Community 11`, `Community 12`, `Community 14`, `Community 15`, `Community 16`, `Community 17`, `Community 18`, `Community 20`, `Community 25`, `Community 28`, `Community 30`, `Community 39`, `Community 47`?**
  _High betweenness centrality (0.278) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 6`, `Community 7`, `Community 8`, `Community 11`, `Community 12`, `Community 13`, `Community 15`, `Community 16`, `Community 17`, `Community 20`, `Community 25`, `Community 28`, `Community 30`?**
  _High betweenness centrality (0.113) - this node is a cross-community bridge._
- **Why does `getPool()` connect `Community 2` to `Community 0`, `Community 1`, `Community 3`, `Community 6`, `Community 8`, `Community 11`, `Community 12`, `Community 13`, `Community 15`, `Community 17`, `Community 18`, `Community 51`, `Community 20`, `Community 24`, `Community 25`, `Community 28`, `Community 30`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **Are the 172 inferred relationships involving `POST()` (e.g. with `requireTileAccess()` and `createAgentGraph()`) actually correct?**
  _`POST()` has 172 INFERRED edges - model-reasoned connections that need verification._
- **Are the 277 inferred relationships involving `getPool()` (e.g. with `GET()` and `POST()`) actually correct?**
  _`getPool()` has 277 INFERRED edges - model-reasoned connections that need verification._
- **Are the 132 inferred relationships involving `GET()` (e.g. with `requireAdmin()` and `getAllTileAiSettings()`) actually correct?**
  _`GET()` has 132 INFERRED edges - model-reasoned connections that need verification._
- **Are the 58 inferred relationships involving `DELETE()` (e.g. with `requireAdmin()` and `isKnownTileKey()`) actually correct?**
  _`DELETE()` has 58 INFERRED edges - model-reasoned connections that need verification._