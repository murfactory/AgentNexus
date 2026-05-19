# Graph Report - RSM-Solution-Nexus  (2026-05-19)

## Corpus Check
- 883 files · ~710,337 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3214 nodes · 5233 edges · 83 communities detected
- Extraction: 67% EXTRACTED · 33% INFERRED · 0% AMBIGUOUS · INFERRED: 1748 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 33|Community 33]]
- [[_COMMUNITY_Community 34|Community 34]]
- [[_COMMUNITY_Community 35|Community 35]]
- [[_COMMUNITY_Community 36|Community 36]]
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
- [[_COMMUNITY_Community 55|Community 55]]
- [[_COMMUNITY_Community 56|Community 56]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 60|Community 60]]
- [[_COMMUNITY_Community 62|Community 62]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 66|Community 66]]
- [[_COMMUNITY_Community 67|Community 67]]
- [[_COMMUNITY_Community 71|Community 71]]
- [[_COMMUNITY_Community 72|Community 72]]
- [[_COMMUNITY_Community 75|Community 75]]
- [[_COMMUNITY_Community 76|Community 76]]
- [[_COMMUNITY_Community 77|Community 77]]
- [[_COMMUNITY_Community 78|Community 78]]
- [[_COMMUNITY_Community 79|Community 79]]
- [[_COMMUNITY_Community 80|Community 80]]
- [[_COMMUNITY_Community 83|Community 83]]
- [[_COMMUNITY_Community 88|Community 88]]
- [[_COMMUNITY_Community 89|Community 89]]
- [[_COMMUNITY_Community 102|Community 102]]
- [[_COMMUNITY_Community 104|Community 104]]
- [[_COMMUNITY_Community 215|Community 215]]
- [[_COMMUNITY_Community 216|Community 216]]
- [[_COMMUNITY_Community 374|Community 374]]
- [[_COMMUNITY_Community 375|Community 375]]
- [[_COMMUNITY_Community 376|Community 376]]
- [[_COMMUNITY_Community 377|Community 377]]
- [[_COMMUNITY_Community 378|Community 378]]
- [[_COMMUNITY_Community 379|Community 379]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 362 edges
2. `getPool()` - 361 edges
3. `GET()` - 314 edges
4. `DELETE()` - 126 edges
5. `PATCH()` - 119 edges
6. `PUT()` - 54 edges
7. `AzureDevOpsService` - 35 edges
8. `processIssue()` - 31 edges
9. `indexContent()` - 28 edges
10. `withRlsContext()` - 25 edges

## Surprising Connections (you probably didn't know these)
- `GET()` --calls--> `addWeeksIso()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\resource-planner\lib\weeks.ts
- `GET()` --calls--> `weekRangeIso()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\resource-planner\lib\weeks.ts
- `POST()` --calls--> `createAgentGraph()`  [INFERRED]
  app\api\workspace\work-packages\route.ts → features\agents\lib\langgraph-engine.ts
- `toBuffer()` --calls--> `main()`  [INFERRED]
  app\api\knowledge-base\service.ts → scripts\generate-starter-templates.ts
- `createSession()` --calls--> `getPool()`  [INFERRED]
  features\al-app-factory\lib\sessions.server.ts → shared\lib\db\sql-client.ts

## Hyperedges (group relationships)
- **Swarm V3 Input Form Pipeline (InputSchema types → InputForm component → Drawer integration → Backend persist)** — swarm_v3_m2b1_inputschema_types, swarm_v3_m2b1_inputform, swarm_v3_m2b2_picker_types, swarm_v3_m2b2_mission_resolver [EXTRACTED 0.92]
- **Swarm V3 MCP Integration (Bridge + Engine Tool-Mount + Admin UI)** — swarm_v3_m3b1_mcp_bridge, swarm_v3_m3b1_engine_integration, swarm_v3_m3b2_mcp_admin_page, swarm_v3_m3b2_mcp_multi_select [EXTRACTED 0.90]
- **Projektscoping DB Schema (Catalog tables + ScopingProjects sidecar + Lazy Items)** — projektscoping_design_catalog_tables, projektscoping_design_scopingprojects, projektscoping_design_lazy_materialization, projektscoping_phase1_migration044 [EXTRACTED 0.95]

## Communities

### Community 0 - "Community 0"
Cohesion: 0.01
Nodes (147): requireAdmin(), allocate(), isoWeekToMonday(), fail(), ok(), authenticateAndBuildContext(), AuthError, computeNextRun() (+139 more)

### Community 1 - "Community 1"
Cohesion: 0.01
Nodes (180): del(), delGroup(), patchHours(), jsonFetch(), submit(), loadOverview(), AzureDevOpsService, walk() (+172 more)

### Community 2 - "Community 2"
Cohesion: 0.01
Nodes (246): canDeleteLead(), canEditLead(), canSeeLead(), computeOverbookings(), computeWeeklyUsage(), createAssignment(), deleteAllocation(), deleteAssignmentGroup() (+238 more)

### Community 3 - "Community 3"
Cohesion: 0.03
Nodes (75): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+67 more)

### Community 4 - "Community 4"
Cohesion: 0.03
Nodes (62): askHandler(), writeAuditLog(), deriveResourceIdHash(), deriveResourceType(), withAudit(), andFilter(), clampTopK(), escapeOData() (+54 more)

### Community 5 - "Community 5"
Cohesion: 0.02
Nodes (91): Agent Factory (Workflow Builder), Agent Squad (7 Agents), AL-App Factory Feature, Dev Board Kanban, Inconsistent language (DE labels + EN code), Knowledge Base (RAG), RSM Solution Nexus â€” App Analysis, Settings Page (5 Areas) (+83 more)

### Community 6 - "Community 6"
Cohesion: 0.03
Nodes (86): AI-Service Cleanup (remove OpenAI/Z.ai/Anthropic paths), DevOps & Project Module, claude-code-service.ts Deletion, Dev Board Worker Foundry-Umbau Open Question, GPT-5.4 Foundry with gpt-4o fallback, Epicâ†’Featureâ†’Requirementâ†’Taskâ†’Test Case Hierarchy, streamProposal API + Stream UI, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+78 more)

### Community 7 - "Community 7"
Cohesion: 0.03
Nodes (80): ADO Custom WIT 'Decision', ADO Inherited Process (RSM Projektplaner), ADO Custom WIT 'Risk' (P/I/Mitigation), Azure Storage Account (rsmnxsstgprd / rsmnxsstgstg), Azure Blob Storage with Managed Identity, Azure Foundry Structured JSON Extraction, Azure Blob Audit Storage, shared/lib/services/blob-storage.ts (+72 more)

### Community 8 - "Community 8"
Cohesion: 0.04
Nodes (61): buildSystemPrompt(), buildUserPrompt(), loadChannelContext(), parseSupervisorResult(), resolveRole(), resolveSkills(), runAgentNode(), runSingleAgent() (+53 more)

### Community 9 - "Community 9"
Cohesion: 0.07
Nodes (53): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+45 more)

### Community 10 - "Community 10"
Cohesion: 0.06
Nodes (51): client(), deleteBlob(), getDownloadUrl(), uploadBuffer(), createSnapshot(), adaptDecisionForPpt(), adaptRiskForPpt(), adoUrl() (+43 more)

### Community 11 - "Community 11"
Cohesion: 0.04
Nodes (33): addContact(), removeContact(), saveContact(), remove(), toggleEnabled(), triggerSync(), load(), extractExcelText() (+25 more)

### Community 12 - "Community 12"
Cohesion: 0.06
Nodes (48): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+40 more)

### Community 13 - "Community 13"
Cohesion: 0.05
Nodes (37): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), exportPng(), wrapWithTheme() (+29 more)

### Community 14 - "Community 14"
Cohesion: 0.06
Nodes (47): buildResultSummaryV3(), createAgentsFromFlowV3(), evaluateCondition(), findReadyNodes(), formatRuntime(), initializeFlowState(), isSwarmPaused(), notifySwarmDone() (+39 more)

### Community 15 - "Community 15"
Cohesion: 0.05
Nodes (31): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), deepResearchLead(), normalize() (+23 more)

### Community 16 - "Community 16"
Cohesion: 0.09
Nodes (39): renderAmpelDot(), formatWeekOption(), weekFromClientX(), buildCoverLogo(), buildCoverMosaic(), buildPptx(), buildSlide10Disclaimer(), buildSlide1Cover() (+31 more)

### Community 17 - "Community 17"
Cohesion: 0.06
Nodes (46): TranscriptDetail component, TranscriptsOverview, Doc-RAG Kundenhub M2 Plan, /de/knowledge/transcripts subpage, TranscriptCard list-row component, transcripts-api.ts client wrapper, TranscriptUploadDialog component, KnowledgeSourceChips (+38 more)

### Community 18 - "Community 18"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 19 - "Community 19"
Cohesion: 0.08
Nodes (24): buildOverview(), getCostOverview(), readSnapshot(), writeSnapshot(), bumpNotifyAttempts(), insertFeedbackReport(), listOpenReports(), lookupUserIdByEmail() (+16 more)

### Community 20 - "Community 20"
Cohesion: 0.07
Nodes (35): Admin Catalog UI (/settings/scope-catalog), Scope Catalog Tables (ScopeCatalogGroups/Sections/Items), Dual Status Sets (Projects.status vs ScopingProjects.status), Lazy Materialization of ScopingProjectItems (on touch only), Projektscoping Motivation (Excel Scope & Estimate v20 digitization), Projektscoping Future Phases (Pricing, Migration, Timeline, Export, Cross-Feature), Region as String ('US'|'DE') — design rationale, ScopingProjects table (1:1 sidecar to Projects, UUID FK) (+27 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (25): handlePush(), extractDocxText(), approxTokens(), chunkBySpeaker(), chunkPlainText(), deleteAllChunksForTranscript(), embedAll(), generateSummary() (+17 more)

### Community 22 - "Community 22"
Cohesion: 0.09
Nodes (31): Engine MCP Tool-Mount (buildToolsForAgent + mcp_connection_ids), shared/lib/azure/key-vault.ts (getKeyVaultSecret), mcp-bridge.ts (connectMcp + probeMcp), McpConnection type (transport/authType/authSecretRef), GitHub + MS-Learn MCP system seeds (Migration 040), Swarm V3 M3b-1: MCP-Bridge Backend + Engine Integration, MCP Tool Name Prefix (connection-name slug, e.g. github.create_repository), Admin Page /admin/mcp-servers (+23 more)

### Community 23 - "Community 23"
Cohesion: 0.09
Nodes (25): createDiagram(), addFolderMember(), createFolder(), createSession(), deleteFolder(), deleteSession(), getFolderById(), getSessionById() (+17 more)

### Community 24 - "Community 24"
Cohesion: 0.08
Nodes (28): Admin Feedback-Worker Subpage, Anthropic API Token Blocker, Azure VM dev-board-worker, Claude Code CLI, feedback-worker.service, GitHub Token Blocker, Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+20 more)

### Community 25 - "Community 25"
Cohesion: 0.07
Nodes (28): Admin-only access (requireAdmin + client guard), app/api/azure-costs/route.ts, App Service Configuration, App Service rsm-nxs-prd-8r2, App Service rsm-nxs-stg-4q7, az login + az account set, az role assignment create, az webapp identity assign (+20 more)

### Community 26 - "Community 26"
Cohesion: 0.12
Nodes (20): buildClaudePrompt(), buildReviewPrompt(), createPullRequest(), runAutomation(), runClaudeCode(), runGit(), analyzeWorkItemWithClaude(), buildAnalysisPrompt() (+12 more)

### Community 27 - "Community 27"
Cohesion: 0.08
Nodes (12): CustomerHubDetail(), DevOpsDashboard(), AdminHubPage(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle() (+4 more)

### Community 28 - "Community 28"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 29 - "Community 29"
Cohesion: 0.14
Nodes (6): handleSend(), discard(), saveEdit(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 30 - "Community 30"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 31 - "Community 31"
Cohesion: 0.25
Nodes (7): createNewChat(), createSession(), deleteSession(), handleAgentChange(), handleSendMessage(), scrollToBottom(), updateSessionMessages()

### Community 33 - "Community 33"
Cohesion: 0.25
Nodes (2): AgentMetrics, TelemetryService

### Community 34 - "Community 34"
Cohesion: 0.22
Nodes (9): Circuit Breaker and Self-Loop Guard, Claude Code CLI bypassPermissions Mode, ConsoleBufferProvider Ringbuffer, Feedback Auto-Fix Runner M1 Plan, Feedback Dialog Bug/Feature Tabs, Feedback Widget Spec, FeedbackWorkerJobs and FeedbackWorkerEvents Tables, Feedback Worker systemd Service (+1 more)

### Community 35 - "Community 35"
Cohesion: 0.22
Nodes (9): A2A Communication via Channels + Direct Messaging, ACI-Sandboxed Code Execution, Agent Roles + Skills + Visual Canvas, Git-Based Swarm Output Storage, Flow-Graph Engine V3, Lead Coordinator with Recursive Spawning, Swarm V2 Redesign Spec, Hard-Cut Removal of V1 Phase Wrappers (+1 more)

### Community 36 - "Community 36"
Cohesion: 0.39
Nodes (9): Direct-launch from team library page.tsx, getTeamTemplates helper, Trap: is_system encoded as user_id IS NULL, Swarm V3 M2a Team-Templates Library Plan, TeamLibrary parent component, TeamLibraryCard component, TeamLibraryDetailDrawer, TemplatePickerModal wired to TeamLibrary (+1 more)

### Community 38 - "Community 38"
Cohesion: 0.46
Nodes (7): confirmTarget(), ensureTrackingTable(), getAppliedMigrations(), main(), pickDatabase(), recordApplied(), splitBatches()

### Community 39 - "Community 39"
Cohesion: 0.29
Nodes (3): cloneWorkItem(), DevOpsService, getAzDevConnection()

### Community 40 - "Community 40"
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 41 - "Community 41"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 42 - "Community 42"
Cohesion: 0.33
Nodes (4): TemplateConfigBlock(), escapeHtml(), renderDescription(), renderTitle()

### Community 43 - "Community 43"
Cohesion: 0.38
Nodes (4): setTab(), detectSourceType(), handleSubmit(), reset()

### Community 44 - "Community 44"
Cohesion: 0.4
Nodes (2): handleLaunch(), handlePickTemplate()

### Community 45 - "Community 45"
Cohesion: 0.47
Nodes (3): addField(), removeField(), updateGroup()

### Community 46 - "Community 46"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 47 - "Community 47"
Cohesion: 0.33
Nodes (3): detectColumnMapping(), handlePreview(), onCsvParsed()

### Community 48 - "Community 48"
Cohesion: 0.33
Nodes (6): Admin-Managed Template Library, Diagram Generator Spec, Doc Generator Canvas Spec, Mermaid Chat-Driven Iteration, Mermaid Export PNG 2x / SVG / Clipboard, Pixel-Perfect .docx Template Export

### Community 49 - "Community 49"
Cohesion: 0.33
Nodes (6): Blueprint idRegistry, Migration 026 AlFactorySessions, Milestone Persistence, Milestone Reliability + Tests, Milestone UX-Polish, AL App Factory Rund Machen Design

### Community 50 - "Community 50"
Cohesion: 0.4
Nodes (6): M2 AI-Designer (designer tab + persisted chat sessions), M1 CSV Import (from-csv tab + DevOpsPushFlow), Migration 042: DevOpsTestDesignerSessions + Messages, DevOps Test Case Import + AI-Designer Implementation Plan, TestCase Zod Schema (test-case-types.ts), buildStepsXml (test-steps-xml.ts, ActionStep double-quote attrs)

### Community 51 - "Community 51"
Cohesion: 0.47
Nodes (6): Approval-Inbox Page /swarm/skill-learnings, Skill Learning Guardrails (max 1 open proposal, 7-day cooloff, min 3 signals, confidence 0.5), learning-capture.ts (captureLearnings fire-and-forget hook), Swarm V3 M4-1: Skill-Learning-Loop (Foundry-Vorschlag + Approval-Inbox), SkillLearningDiff component (side-by-side diff old vs new snippet), SkillVersion type (proposed/active/archived/rejected)

### Community 52 - "Community 52"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 53 - "Community 53"
Cohesion: 0.5
Nodes (3): handleTileAiError(), TileAiDisabledError, tileAiDisabledResponse()

### Community 54 - "Community 54"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 55 - "Community 55"
Cohesion: 0.4
Nodes (5): Plan: Doc Generator M1 Foundation, VARBINARY(MAX) vs Blob Storage MVP Rationale, docxtemplater placeholder auto-detection, Admin-managed Word template library (.docx), Rationale: VARBINARY(MAX) over Blob for templates

### Community 56 - "Community 56"
Cohesion: 0.4
Nodes (5): Submit creates GHE issue with screenshot, Plan: Feedback Widget, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 58 - "Community 58"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 59 - "Community 59"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 60 - "Community 60"
Cohesion: 0.67
Nodes (2): computeForecast(), formatMonth()

### Community 62 - "Community 62"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 65 - "Community 65"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 66 - "Community 66"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 67 - "Community 67"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 71 - "Community 71"
Cohesion: 0.83
Nodes (3): buildSql(), safeVar(), sqlEscape()

### Community 72 - "Community 72"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 75 - "Community 75"
Cohesion: 0.67
Nodes (1): FeedbackCollector

### Community 76 - "Community 76"
Cohesion: 0.5
Nodes (4): Reuse webSearchTool + generateCompletion Rationale, INT user_id (not NVARCHAR) Rationale, Leads Tile M1 Base CRM Plan, Leads Tile M2 Enrichment Plan

### Community 77 - "Community 77"
Cohesion: 0.5
Nodes (4): DevOps From Document Plan, Multi-File Extractor (PDF/DOCX/PPTX/MD/Image), streamObject + Zod Schema Workflow, Work Item Hierarchy (Epicâ†’Featureâ†’Requirementâ†’Taskâ†’TestCase)

### Community 78 - "Community 78"
Cohesion: 0.5
Nodes (4): usePageTitle Hook, Plural URL Convention, Consistent Top-Bar Design, TopBar Component

### Community 79 - "Community 79"
Cohesion: 1.0
Nodes (2): hasPermission(), requirePermission()

### Community 80 - "Community 80"
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 83 - "Community 83"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 88 - "Community 88"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 89 - "Community 89"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 102 - "Community 102"
Cohesion: 0.67
Nodes (1): McpError

### Community 104 - "Community 104"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 215 - "Community 215"
Cohesion: 1.0
Nodes (2): Resource Planner Plan, Stub-Mode Before Migration 024 Rationale

### Community 216 - "Community 216"
Cohesion: 1.0
Nodes (2): AL-App Factory Restructure Spec, Feature Directory Naming Convention

### Community 374 - "Community 374"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

### Community 375 - "Community 375"
Cohesion: 1.0
Nodes (1): Hardcoded user-1 in agents/sessions

### Community 376 - "Community 376"
Cohesion: 1.0
Nodes (1): No test suite exists

### Community 377 - "Community 377"
Cohesion: 1.0
Nodes (1): README â€” Next.js bootstrap notes

### Community 378 - "Community 378"
Cohesion: 1.0
Nodes (1): MeetingTranscript type

### Community 379 - "Community 379"
Cohesion: 1.0
Nodes (1): RSM Ebner Stolz Brand Logo (white variant, PNG)

## Knowledge Gaps
- **273 isolated node(s):** `Extract scope catalog from RSM Excel and emit JSON.  Usage: python scripts/extra`, `Convert a JSON catalog (from extract-scope-catalog.py) to a TS seed file.  Usage`, `i18n routing (de default, en supported)`, `LanguageSwitcher Component`, `App Directory Refactor to [locale]/` (+268 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 33`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 41`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 44`** (6 nodes): `page.tsx`, `handleBack()`, `handleLaunch()`, `handleNewSwarm()`, `handleOpenSwarm()`, `handlePickTemplate()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 52`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 58`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 59`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 60`** (4 nodes): `forecast-card.tsx`, `computeForecast()`, `DeltaBadge()`, `formatMonth()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 62`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 65`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 66`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 67`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 75`** (4 nodes): `FeedbackCollector`, `.storeCorrection()`, `.submitFeedback()`, `feedback-collector.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 79`** (3 nodes): `hasPermission()`, `requirePermission()`, `rbac.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 80`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 83`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 88`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 89`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 102`** (3 nodes): `McpError`, `.constructor()`, `errors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 215`** (2 nodes): `Resource Planner Plan`, `Stub-Mode Before Migration 024 Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 216`** (2 nodes): `AL-App Factory Restructure Spec`, `Feature Directory Naming Convention`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 374`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 375`** (1 nodes): `Hardcoded user-1 in agents/sessions`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 376`** (1 nodes): `No test suite exists`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 377`** (1 nodes): `README â€” Next.js bootstrap notes`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 378`** (1 nodes): `MeetingTranscript type`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 379`** (1 nodes): `RSM Ebner Stolz Brand Logo (white variant, PNG)`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 7`, `Community 8`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 15`, `Community 16`, `Community 18`, `Community 19`, `Community 21`, `Community 23`, `Community 26`, `Community 39`, `Community 53`, `Community 75`?**
  _High betweenness centrality (0.221) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 7`, `Community 8`, `Community 9`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 18`, `Community 19`, `Community 21`, `Community 23`, `Community 26`?**
  _High betweenness centrality (0.134) - this node is a cross-community bridge._
- **Why does `getPool()` connect `Community 2` to `Community 0`, `Community 3`, `Community 4`, `Community 8`, `Community 10`, `Community 11`, `Community 12`, `Community 13`, `Community 14`, `Community 19`, `Community 21`, `Community 54`, `Community 23`, `Community 26`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Are the 216 inferred relationships involving `POST()` (e.g. with `GET()` and `requireTileAccess()`) actually correct?**
  _`POST()` has 216 INFERRED edges - model-reasoned connections that need verification._
- **Are the 353 inferred relationships involving `getPool()` (e.g. with `clear()` and `GET()`) actually correct?**
  _`getPool()` has 353 INFERRED edges - model-reasoned connections that need verification._
- **Are the 162 inferred relationships involving `GET()` (e.g. with `POST()` and `requireAdmin()`) actually correct?**
  _`GET()` has 162 INFERRED edges - model-reasoned connections that need verification._
- **Are the 71 inferred relationships involving `DELETE()` (e.g. with `requireAdmin()` and `isKnownTileKey()`) actually correct?**
  _`DELETE()` has 71 INFERRED edges - model-reasoned connections that need verification._