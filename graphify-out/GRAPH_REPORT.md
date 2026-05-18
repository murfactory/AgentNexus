# Graph Report - RSM-Solution-Nexus  (2026-05-18)

## Corpus Check
- 827 files · ~684,275 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3099 nodes · 5020 edges · 83 communities detected
- Extraction: 68% EXTRACTED · 32% INFERRED · 0% AMBIGUOUS · INFERRED: 1630 edges (avg confidence: 0.8)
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
- [[_COMMUNITY_Community 57|Community 57]]
- [[_COMMUNITY_Community 58|Community 58]]
- [[_COMMUNITY_Community 59|Community 59]]
- [[_COMMUNITY_Community 61|Community 61]]
- [[_COMMUNITY_Community 64|Community 64]]
- [[_COMMUNITY_Community 65|Community 65]]
- [[_COMMUNITY_Community 66|Community 66]]
- [[_COMMUNITY_Community 70|Community 70]]
- [[_COMMUNITY_Community 71|Community 71]]
- [[_COMMUNITY_Community 74|Community 74]]
- [[_COMMUNITY_Community 75|Community 75]]
- [[_COMMUNITY_Community 76|Community 76]]
- [[_COMMUNITY_Community 77|Community 77]]
- [[_COMMUNITY_Community 78|Community 78]]
- [[_COMMUNITY_Community 79|Community 79]]
- [[_COMMUNITY_Community 82|Community 82]]
- [[_COMMUNITY_Community 87|Community 87]]
- [[_COMMUNITY_Community 88|Community 88]]
- [[_COMMUNITY_Community 100|Community 100]]
- [[_COMMUNITY_Community 102|Community 102]]
- [[_COMMUNITY_Community 104|Community 104]]
- [[_COMMUNITY_Community 208|Community 208]]
- [[_COMMUNITY_Community 209|Community 209]]
- [[_COMMUNITY_Community 358|Community 358]]
- [[_COMMUNITY_Community 359|Community 359]]
- [[_COMMUNITY_Community 360|Community 360]]
- [[_COMMUNITY_Community 361|Community 361]]
- [[_COMMUNITY_Community 362|Community 362]]
- [[_COMMUNITY_Community 363|Community 363]]

## God Nodes (most connected - your core abstractions)
1. `POST()` - 357 edges
2. `getPool()` - 350 edges
3. `GET()` - 308 edges
4. `DELETE()` - 122 edges
5. `PATCH()` - 114 edges
6. `PUT()` - 53 edges
7. `AzureDevOpsService` - 35 edges
8. `processIssue()` - 31 edges
9. `indexContent()` - 28 edges
10. `getUserByEmail()` - 22 edges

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
Nodes (137): requireAdmin(), fail(), ok(), authenticateAndBuildContext(), AuthError, computeNextRun(), validateCron(), canAccessCustomer() (+129 more)

### Community 1 - "Community 1"
Cohesion: 0.01
Nodes (179): del(), delGroup(), patchHours(), jsonFetch(), submit(), loadOverview(), AzureDevOpsService, walk() (+171 more)

### Community 2 - "Community 2"
Cohesion: 0.01
Nodes (236): computeOverbookings(), computeWeeklyUsage(), createAssignment(), deleteAllocation(), deleteAssignmentGroup(), getAllocation(), getAssignmentGroupHeader(), listAllocations() (+228 more)

### Community 3 - "Community 3"
Cohesion: 0.02
Nodes (94): askHandler(), writeAuditLog(), withAudit(), fetchAllCostData(), fetchMonthlyTrend(), fetchMtdByDimension(), fetchMtdByResourceGroupWithServices(), fetchPreviousMonthByService() (+86 more)

### Community 4 - "Community 4"
Cohesion: 0.03
Nodes (110): buildContainerGroupName(), buildStartupScript(), calculateCost(), checkCostLimits(), createAciClient(), executeCode(), getAzureConfig(), getContainerImage() (+102 more)

### Community 5 - "Community 5"
Cohesion: 0.03
Nodes (71): enrichChunk(), formatPageFieldsForIndex(), formatTableFieldsForIndex(), parseALFile(), parseAppJson(), chunkCodeFile(), extractBraceFunctions(), extractFunctions() (+63 more)

### Community 6 - "Community 6"
Cohesion: 0.02
Nodes (92): Agent Factory (Workflow Builder), Agent Squad (7 Agents), AL-App Factory Feature, Dev Board Kanban, DevOps & Project Module, Inconsistent language (DE labels + EN code), Knowledge Base (RAG), RSM Solution Nexus â€” App Analysis (+84 more)

### Community 7 - "Community 7"
Cohesion: 0.03
Nodes (85): AI-Service Cleanup (remove OpenAI/Z.ai/Anthropic paths), claude-code-service.ts Deletion, Dev Board Worker Foundry-Umbau Open Question, GPT-5.4 Foundry with gpt-4o fallback, Epicâ†’Featureâ†’Requirementâ†’Taskâ†’Test Case Hierarchy, streamProposal API + Stream UI, Document Extractor (PDF/DOCX/PPTX/MD/Image), Epic/Feature/Requirement/Task/TestCase (+77 more)

### Community 8 - "Community 8"
Cohesion: 0.03
Nodes (80): ADO Custom WIT 'Decision', ADO Inherited Process (RSM Projektplaner), ADO Custom WIT 'Risk' (P/I/Mitigation), Azure Storage Account (rsmnxsstgprd / rsmnxsstgstg), Azure Blob Storage with Managed Identity, Azure Foundry Structured JSON Extraction, Azure Blob Audit Storage, shared/lib/services/blob-storage.ts (+72 more)

### Community 9 - "Community 9"
Cohesion: 0.04
Nodes (47): AICodingAgent, buildAzureModel(), generateCompletion(), generateCompletionWithTools(), getAIModel(), getVercelAIModel(), getModelFor(), handlePush() (+39 more)

### Community 10 - "Community 10"
Cohesion: 0.07
Nodes (53): extractDecision(), extractPlan(), runClaude(), safeJsonParse(), checkoutMainFresh(), commitAll(), configureIdentity(), createBranchFromMain() (+45 more)

### Community 11 - "Community 11"
Cohesion: 0.06
Nodes (35): async(), onToggleShare(), buildAutoFixPrompt(), checkMermaidParse(), onSend(), sendMessage(), remove(), copyPngToClipboard() (+27 more)

### Community 12 - "Community 12"
Cohesion: 0.07
Nodes (44): client(), deleteBlob(), getDownloadUrl(), uploadBuffer(), adaptDecisionForPpt(), adaptRiskForPpt(), adoUrl(), categorize() (+36 more)

### Community 13 - "Community 13"
Cohesion: 0.09
Nodes (39): renderAmpelDot(), formatWeekOption(), weekFromClientX(), buildCoverLogo(), buildCoverMosaic(), buildPptx(), buildSlide10Disclaimer(), buildSlide1Cover() (+31 more)

### Community 14 - "Community 14"
Cohesion: 0.06
Nodes (46): TranscriptDetail component, TranscriptsOverview, Doc-RAG Kundenhub M2 Plan, /de/knowledge/transcripts subpage, TranscriptCard list-row component, transcripts-api.ts client wrapper, TranscriptUploadDialog component, KnowledgeSourceChips (+38 more)

### Community 15 - "Community 15"
Cohesion: 0.06
Nodes (27): requireCustomerIndices(), handleAddSkill(), handleLabelChange(), handleRemoveSkill(), handleToggleTool(), update(), updateConfig(), ensureIndex() (+19 more)

### Community 16 - "Community 16"
Cohesion: 0.07
Nodes (17): addContact(), removeContact(), saveContact(), remove(), toggleEnabled(), triggerSync(), load(), extractExcelText() (+9 more)

### Community 17 - "Community 17"
Cohesion: 0.08
Nodes (10): loadBlueprintFromRepo(), buildIdRegistryFromBlueprint(), migrateBlueprint(), BuildMonitor, DebugAgent, createALRepo(), GitHubService, parseALCodeToFiles() (+2 more)

### Community 18 - "Community 18"
Cohesion: 0.07
Nodes (35): Admin Catalog UI (/settings/scope-catalog), Scope Catalog Tables (ScopeCatalogGroups/Sections/Items), Dual Status Sets (Projects.status vs ScopingProjects.status), Lazy Materialization of ScopingProjectItems (on touch only), Projektscoping Motivation (Excel Scope & Estimate v20 digitization), Projektscoping Future Phases (Pricing, Migration, Timeline, Export, Cross-Feature), Region as String ('US'|'DE') — design rationale, ScopingProjects table (1:1 sidecar to Projects, UUID FK) (+27 more)

### Community 19 - "Community 19"
Cohesion: 0.09
Nodes (31): Engine MCP Tool-Mount (buildToolsForAgent + mcp_connection_ids), shared/lib/azure/key-vault.ts (getKeyVaultSecret), mcp-bridge.ts (connectMcp + probeMcp), McpConnection type (transport/authType/authSecretRef), GitHub + MS-Learn MCP system seeds (Migration 040), Swarm V3 M3b-1: MCP-Bridge Backend + Engine Integration, MCP Tool Name Prefix (connection-name slug, e.g. github.create_repository), Admin Page /admin/mcp-servers (+23 more)

### Community 20 - "Community 20"
Cohesion: 0.13
Nodes (23): canDeleteLead(), canEditLead(), canSeeLead(), createContact(), deleteContact(), listContacts(), requireLeadAccess(), rowToContact() (+15 more)

### Community 21 - "Community 21"
Cohesion: 0.08
Nodes (28): Admin Feedback-Worker Subpage, Anthropic API Token Blocker, Azure VM dev-board-worker, Claude Code CLI, feedback-worker.service, GitHub Token Blocker, Claude Sonnet 4.6 via Azure Foundry, Document Extractor (PDF/DOCX/PPTX/MD/Image) (+20 more)

### Community 22 - "Community 22"
Cohesion: 0.07
Nodes (28): Admin-only access (requireAdmin + client guard), app/api/azure-costs/route.ts, App Service Configuration, App Service rsm-nxs-prd-8r2, App Service rsm-nxs-stg-4q7, az login + az account set, az role assignment create, az webapp identity assign (+20 more)

### Community 23 - "Community 23"
Cohesion: 0.12
Nodes (20): buildClaudePrompt(), buildReviewPrompt(), createPullRequest(), runAutomation(), runClaudeCode(), runGit(), analyzeWorkItemWithClaude(), buildAnalysisPrompt() (+12 more)

### Community 24 - "Community 24"
Cohesion: 0.21
Nodes (24): buildObjectSymbol(), buildSignature(), countParen(), extractEnumValues(), extractFieldModifications(), extractMembers(), extractObsolete(), extractPageActions() (+16 more)

### Community 25 - "Community 25"
Cohesion: 0.1
Nodes (10): CustomerHubDetail(), DevOpsDashboard(), AdminHubPage(), CustomersOverviewPage(), ResourcePlannerPage(), SharedHubsPage(), PageTitle(), usePageTitle() (+2 more)

### Community 26 - "Community 26"
Cohesion: 0.13
Nodes (10): ALGenerator, generateCodeunitAL(), generateEnumAL(), generatePageAL(), generateTableAL(), handleAcceptProposal(), createEmptyRegistry(), getOrAssignId() (+2 more)

### Community 27 - "Community 27"
Cohesion: 0.16
Nodes (11): buildOverview(), getCostOverview(), readSnapshot(), writeSnapshot(), formatMoney(), alertAlreadyFired(), checkAndNotifyThresholds(), getThresholds() (+3 more)

### Community 28 - "Community 28"
Cohesion: 0.14
Nodes (6): handleSend(), discard(), saveEdit(), onUpdate(), handleAddLanguage(), handleTranslationChange()

### Community 29 - "Community 29"
Cohesion: 0.14
Nodes (16): Projektplaner Implementation Plan, Migration 028 Projektplaner Schema, PPTX Export Pipeline (docxtemplater + sharp), Shared Projects Table, easy-template-x token replacement library, Weekly Status PPTX Template README, Docxtemplater Pixel-Perfect Export, Mammoth Live Preview (90% fidelity) (+8 more)

### Community 30 - "Community 30"
Cohesion: 0.25
Nodes (7): createNewChat(), createSession(), deleteSession(), handleAgentChange(), handleSendMessage(), scrollToBottom(), updateSessionMessages()

### Community 31 - "Community 31"
Cohesion: 0.2
Nodes (1): handlePauseResume()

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
Cohesion: 0.25
Nodes (8): BRD/SVD Prompt Migration to doc-generator, AL App Factory Polish (Rund machen), AL-App Factory Restructuring, AlFactorySessions DB Persistence (Migration 026), Target Structure: features/al-app-factory/, Diagram Generator Design, AI-Chat to Mermaid Diagram, diagram_sessions / diagram_messages Tables

### Community 40 - "Community 40"
Cohesion: 0.33
Nodes (2): emptyEpic(), ProposalTree()

### Community 41 - "Community 41"
Cohesion: 0.33
Nodes (4): TemplateConfigBlock(), escapeHtml(), renderDescription(), renderTitle()

### Community 42 - "Community 42"
Cohesion: 0.4
Nodes (2): handleLaunch(), handlePickTemplate()

### Community 43 - "Community 43"
Cohesion: 0.33
Nodes (3): detectColumnMapping(), handlePreview(), onCsvParsed()

### Community 44 - "Community 44"
Cohesion: 0.47
Nodes (3): accept(), handleDrop(), pasteFromClipboard()

### Community 45 - "Community 45"
Cohesion: 0.4
Nodes (2): DevOpsService, getAzDevConnection()

### Community 46 - "Community 46"
Cohesion: 0.33
Nodes (6): Admin-Managed Template Library, Diagram Generator Spec, Doc Generator Canvas Spec, Mermaid Chat-Driven Iteration, Mermaid Export PNG 2x / SVG / Clipboard, Pixel-Perfect .docx Template Export

### Community 47 - "Community 47"
Cohesion: 0.33
Nodes (6): Blueprint idRegistry, Migration 026 AlFactorySessions, Milestone Persistence, Milestone Reliability + Tests, Milestone UX-Polish, AL App Factory Rund Machen Design

### Community 48 - "Community 48"
Cohesion: 0.4
Nodes (6): M2 AI-Designer (designer tab + persisted chat sessions), M1 CSV Import (from-csv tab + DevOpsPushFlow), Migration 042: DevOpsTestDesignerSessions + Messages, DevOps Test Case Import + AI-Designer Implementation Plan, TestCase Zod Schema (test-case-types.ts), buildStepsXml (test-steps-xml.ts, ActionStep double-quote attrs)

### Community 49 - "Community 49"
Cohesion: 0.47
Nodes (6): Approval-Inbox Page /swarm/skill-learnings, Skill Learning Guardrails (max 1 open proposal, 7-day cooloff, min 3 signals, confidence 0.5), learning-capture.ts (captureLearnings fire-and-forget hook), Swarm V3 M4-1: Skill-Learning-Loop (Foundry-Vorschlag + Approval-Inbox), SkillLearningDiff component (side-by-side diff old vs new snippet), SkillVersion type (proposed/active/archived/rejected)

### Community 50 - "Community 50"
Cohesion: 0.6
Nodes (3): detectSourceType(), handleSubmit(), reset()

### Community 51 - "Community 51"
Cohesion: 0.5
Nodes (2): handleKeyDown(), handleSend()

### Community 52 - "Community 52"
Cohesion: 0.5
Nodes (3): handleTileAiError(), TileAiDisabledError, tileAiDisabledResponse()

### Community 53 - "Community 53"
Cohesion: 0.7
Nodes (4): ensureMigrationsTable(), getExecutedMigrations(), markMigrationExecuted(), runMigrations()

### Community 54 - "Community 54"
Cohesion: 0.4
Nodes (5): Submit creates GHE issue with screenshot, Plan: Feedback Widget, Feedback Submit Creates GHE Issue, Feedback Auto-Fix Runner M1 Plan, Systemd Service on Azure VM

### Community 55 - "Community 55"
Cohesion: 0.4
Nodes (5): Plan: Doc Generator M1 Foundation, VARBINARY(MAX) vs Blob Storage MVP Rationale, docxtemplater placeholder auto-detection, Admin-managed Word template library (.docx), Rationale: VARBINARY(MAX) over Blob for templates

### Community 57 - "Community 57"
Cohesion: 0.67
Nodes (2): buildMermaid(), RelationDiagram()

### Community 58 - "Community 58"
Cohesion: 0.67
Nodes (2): makeTable(), simpleBlueprintWith()

### Community 59 - "Community 59"
Cohesion: 0.67
Nodes (2): computeForecast(), formatMonth()

### Community 61 - "Community 61"
Cohesion: 0.5
Nodes (2): StageBadge(), stageByNum()

### Community 64 - "Community 64"
Cohesion: 0.5
Nodes (2): ResourcePlannerShell(), usePlannerState()

### Community 65 - "Community 65"
Cohesion: 0.67
Nodes (2): allocationColor(), hashColor()

### Community 66 - "Community 66"
Cohesion: 0.67
Nodes (2): handleKeyDown(), handleSend()

### Community 70 - "Community 70"
Cohesion: 0.83
Nodes (3): buildSql(), safeVar(), sqlEscape()

### Community 71 - "Community 71"
Cohesion: 0.83
Nodes (3): main(), pickDatabase(), splitBatches()

### Community 74 - "Community 74"
Cohesion: 0.5
Nodes (1): LogicAppsClient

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
Cohesion: 0.67
Nodes (1): QueryAgent

### Community 82 - "Community 82"
Cohesion: 1.0
Nodes (2): blueprintWithTable(), emptyBlueprint()

### Community 87 - "Community 87"
Cohesion: 1.0
Nodes (2): updateAt(), updateColumns()

### Community 88 - "Community 88"
Cohesion: 0.67
Nodes (1): RelationshipExtractor

### Community 100 - "Community 100"
Cohesion: 1.0
Nodes (2): hasPermission(), requirePermission()

### Community 102 - "Community 102"
Cohesion: 0.67
Nodes (1): McpError

### Community 104 - "Community 104"
Cohesion: 0.67
Nodes (3): Consistent Top-Bar & Page-Layout Contract, URL Plural Convention (Lists + Details), usePageTitle Hook + PageTitle Provider

### Community 208 - "Community 208"
Cohesion: 1.0
Nodes (2): Resource Planner Plan, Stub-Mode Before Migration 024 Rationale

### Community 209 - "Community 209"
Cohesion: 1.0
Nodes (2): AL-App Factory Restructure Spec, Feature Directory Naming Convention

### Community 358 - "Community 358"
Cohesion: 1.0
Nodes (1): Next.js Bootstrap README

### Community 359 - "Community 359"
Cohesion: 1.0
Nodes (1): Hardcoded user-1 in agents/sessions

### Community 360 - "Community 360"
Cohesion: 1.0
Nodes (1): No test suite exists

### Community 361 - "Community 361"
Cohesion: 1.0
Nodes (1): README â€” Next.js bootstrap notes

### Community 362 - "Community 362"
Cohesion: 1.0
Nodes (1): MeetingTranscript type

### Community 363 - "Community 363"
Cohesion: 1.0
Nodes (1): RSM Ebner Stolz Brand Logo (white variant, PNG)

## Knowledge Gaps
- **273 isolated node(s):** `Extract scope catalog from RSM Excel and emit JSON.  Usage: python scripts/extra`, `Convert a JSON catalog (from extract-scope-catalog.py) to a TS seed file.  Usage`, `i18n routing (de default, en supported)`, `LanguageSwitcher Component`, `App Directory Refactor to [locale]/` (+268 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 31`** (10 nodes): `swarm-dashboard-v2.tsx`, `detailAgentId()`, `handleAgentClick()`, `handleMouseMove()`, `handleMouseUp()`, `handlePauseResume()`, `mapAgentsV2toV1()`, `mapMessagesV2toV1()`, `mapRoleColorToV1Role()`, `mapTasksV2toV1()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 33`** (9 nodes): `AgentMetrics`, `.trackExecution()`, `.trackToolUsage()`, `agent-metrics.ts`, `telemetry.ts`, `TelemetryService`, `.constructor()`, `.trackEvent()`, `.trackException()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 40`** (7 nodes): `proposal-tree.tsx`, `emptyEpic()`, `emptyFeature()`, `emptyReq()`, `emptyTask()`, `emptyTC()`, `ProposalTree()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 42`** (6 nodes): `page.tsx`, `handleBack()`, `handleLaunch()`, `handleNewSwarm()`, `handleOpenSwarm()`, `handlePickTemplate()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 45`** (6 nodes): `DevOpsService`, `.constructor()`, `.createWorkItem()`, `.getWorkItem()`, `getAzDevConnection()`, `devops-service.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 51`** (5 nodes): `operator-console.tsx`, `formatTime()`, `handleKeyDown()`, `handleSend()`, `selectTarget()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 57`** (4 nodes): `relation-diagram.tsx`, `buildMermaid()`, `mermaidSafe()`, `RelationDiagram()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 58`** (4 nodes): `makeField()`, `makeTable()`, `simpleBlueprintWith()`, `al-generator.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 59`** (4 nodes): `forecast-card.tsx`, `computeForecast()`, `DeltaBadge()`, `formatMonth()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 61`** (4 nodes): `stage-badge.tsx`, `stages.ts`, `StageBadge()`, `stageByNum()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 64`** (4 nodes): `resource-planner-shell.tsx`, `use-planner-state.ts`, `ResourcePlannerShell()`, `usePlannerState()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 65`** (4 nodes): `allocationColor()`, `allocationLabel()`, `hashColor()`, `colors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 66`** (4 nodes): `formatTime()`, `handleKeyDown()`, `handleSend()`, `channels-panel.tsx`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 74`** (4 nodes): `LogicAppsClient`, `.constructor()`, `.triggerWorkflow()`, `logic-apps-client.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 75`** (4 nodes): `FeedbackCollector`, `.storeCorrection()`, `.submitFeedback()`, `feedback-collector.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 79`** (3 nodes): `query-agent.ts`, `QueryAgent`, `.interpret()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 82`** (3 nodes): `blueprintWithTable()`, `emptyBlueprint()`, `blueprint-migration.test.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 87`** (3 nodes): `placeholder-editor.tsx`, `updateAt()`, `updateColumns()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 88`** (3 nodes): `relationship-extractor.ts`, `RelationshipExtractor`, `.extractRelationships()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 100`** (3 nodes): `hasPermission()`, `requirePermission()`, `rbac.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 102`** (3 nodes): `McpError`, `.constructor()`, `errors.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 208`** (2 nodes): `Resource Planner Plan`, `Stub-Mode Before Migration 024 Rationale`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 209`** (2 nodes): `AL-App Factory Restructure Spec`, `Feature Directory Naming Convention`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 358`** (1 nodes): `Next.js Bootstrap README`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 359`** (1 nodes): `Hardcoded user-1 in agents/sessions`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 360`** (1 nodes): `No test suite exists`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 361`** (1 nodes): `README â€” Next.js bootstrap notes`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 362`** (1 nodes): `MeetingTranscript type`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 363`** (1 nodes): `RSM Ebner Stolz Brand Logo (white variant, PNG)`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `POST()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 8`, `Community 9`, `Community 74`, `Community 11`, `Community 75`, `Community 45`, `Community 12`, `Community 13`, `Community 17`, `Community 52`, `Community 20`, `Community 23`, `Community 27`?**
  _High betweenness centrality (0.200) - this node is a cross-community bridge._
- **Why does `GET()` connect `Community 0` to `Community 1`, `Community 2`, `Community 3`, `Community 4`, `Community 5`, `Community 8`, `Community 9`, `Community 10`, `Community 11`, `Community 12`, `Community 17`, `Community 20`, `Community 23`, `Community 27`?**
  _High betweenness centrality (0.118) - this node is a cross-community bridge._
- **Are the 212 inferred relationships involving `POST()` (e.g. with `GET()` and `requireTileAccess()`) actually correct?**
  _`POST()` has 212 INFERRED edges - model-reasoned connections that need verification._
- **Are the 342 inferred relationships involving `getPool()` (e.g. with `clear()` and `GET()`) actually correct?**
  _`getPool()` has 342 INFERRED edges - model-reasoned connections that need verification._
- **Are the 157 inferred relationships involving `GET()` (e.g. with `POST()` and `requireAdmin()`) actually correct?**
  _`GET()` has 157 INFERRED edges - model-reasoned connections that need verification._
- **Are the 68 inferred relationships involving `DELETE()` (e.g. with `requireAdmin()` and `isKnownTileKey()`) actually correct?**
  _`DELETE()` has 68 INFERRED edges - model-reasoned connections that need verification._
- **Are the 69 inferred relationships involving `PATCH()` (e.g. with `requireTileAccess()` and `getUserByEmail()`) actually correct?**
  _`PATCH()` has 69 INFERRED edges - model-reasoned connections that need verification._