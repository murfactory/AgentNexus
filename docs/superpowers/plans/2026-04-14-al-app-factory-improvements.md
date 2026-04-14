# AL-App Factory Improvements Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the AL-App Factory feature from MVP to production quality — fix critical issues, improve reliability, and clean up architecture.

**Architecture:** Decompose the monolithic proposal-viewer into focused sub-components, add session persistence via localStorage, implement real error handling across all layers, and replace stubs in build-monitor and debug-agent with working implementations.

**Tech Stack:** Next.js 14, React, TypeScript, Octokit, LangChain, Tailwind CSS

---

## File Structure

### New Files
- `features/al-app-factory/types/blueprint.ts` — All Blueprint types extracted from proposal-viewer
- `features/al-app-factory/components/proposal-viewer/index.tsx` — Slim orchestrator (re-exports ProposalViewer)
- `features/al-app-factory/components/proposal-viewer/section-header.tsx`
- `features/al-app-factory/components/proposal-viewer/table-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/page-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/enum-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/manifest-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/generic-section.tsx`
- `features/al-app-factory/components/proposal-viewer/translation-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/mermaid-renderer.tsx`
- `features/al-app-factory/components/proposal-viewer/object-edit-dialog.tsx`
- `features/al-app-factory/components/proposal-viewer/dev-config-panel.tsx`
- `features/al-app-factory/lib/session-store.ts` — localStorage persistence for proposals/conversations

### Modified Files
- `features/al-app-factory/components/proposal-viewer.tsx` — DELETE (replaced by directory)
- `features/al-app-factory/components/chat-interface.tsx` — Error handling, session persistence, remove hardcoded values
- `features/al-app-factory/lib/al-generator.ts` — Proper app.json with UUID, configurable publisher/version/IDs
- `shared/lib/github/build-monitor.ts` — Real log download and AL compiler error parsing
- `shared/lib/services/github-service.ts` — Add `downloadWorkflowLogs` method
- `features/agents/lib/specialized/debug-agent.ts` — Wire up knowledge base search, remove stubs
- `app/api/al-app-factory/automator/route.ts` — Create PR instead of direct main commit
- `app/api/al-app-factory/generate/route.ts` — Request body validation
- `app/api/al-app-factory/create-app/route.ts` — Request validation, remove artificial delays

---

## Phase 1: Critical

### Task 1: Extract Blueprint Types

**Files:**
- Create: `features/al-app-factory/types/blueprint.ts`

- [ ] **Step 1: Create the types file**

Extract all type/interface exports from `proposal-viewer.tsx` lines 22-116 into a dedicated types file:

```typescript
// features/al-app-factory/types/blueprint.ts

export interface ProposalField {
    name: string;
    type: string;
    caption: string;
    description: string;
}

export interface ProposalTable {
    id: number;
    name: string;
    fields: ProposalField[];
    keys: string[];
    mockData?: Record<string, any>[];
}

export interface ProposalPageField {
    name: string;
    sourceExpression?: string;
    caption?: string;
    type: "Field" | "Group" | "Part";
    subFields?: ProposalPageField[];
}

export interface ProposalPage {
    name: string;
    type: string;
    sourceTable: string;
    caption?: string;
    layout?: ProposalPageField[];
}

export interface ProposalEnum {
    name: string;
    values: string[];
}

export interface ProposalObject {
    id?: number | string;
    name: string;
    type: string;
    description?: string;
    extends?: string;
    publisher?: string;
    version?: string;
    entries?: Record<string, string>;
}

export interface ProposalDependency {
    id: string;
    name: string;
    publisher: string;
    version: string;
}

export interface ProposalManifest {
    id: string;
    name: string;
    publisher: string;
    version: string;
    brief?: string;
    description?: string;
    privacyStatement?: string;
    EULA?: string;
    help?: string;
    url?: string;
    contextSensitiveHelpUrl?: string;
    showMyCode?: boolean;
    runtime?: string;
}

export interface ProposalBlueprint {
    title: string;
    description: string;
    tables: ProposalTable[];
    pages: ProposalPage[];
    enums: ProposalEnum[];
    tableExtensions?: ProposalObject[];
    pageExtensions?: ProposalObject[];
    enumExtensions?: ProposalObject[];
    codeunits?: ProposalObject[];
    interfaces?: ProposalObject[];
    controlAddins?: ProposalObject[];
    queries?: ProposalObject[];
    reports?: ProposalObject[];
    reportExtensions?: ProposalObject[];
    reportLayouts?: ProposalObject[];
    xmlPorts?: ProposalObject[];
    permissions?: ProposalObject[];
    permissionSetExtensions?: ProposalObject[];
    translations?: ProposalObject[];
    resources?: ProposalObject[];
    dependencies?: ProposalDependency[];
    appManifest?: ProposalManifest;
    diagrams?: string[];
}
```

- [ ] **Step 2: Update al-generator.ts import**

Change:
```typescript
import { ProposalBlueprint } from "@/features/al-app-factory/components/proposal-viewer";
```
To:
```typescript
import { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
```

- [ ] **Step 3: Update create-app route import**

In `app/api/al-app-factory/create-app/route.ts`, change:
```typescript
import { ProposalBlueprint } from '@/features/al-app-factory/components/proposal-viewer';
```
To:
```typescript
import { ProposalBlueprint } from '@/features/al-app-factory/types/blueprint';
```

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/types/blueprint.ts features/al-app-factory/lib/al-generator.ts app/api/al-app-factory/create-app/route.ts
git commit -m "refactor: extract Blueprint types into dedicated types file"
```

---

### Task 2: Split proposal-viewer.tsx into Sub-Components

**Files:**
- Create: `features/al-app-factory/components/proposal-viewer/section-header.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/table-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/page-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/enum-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/manifest-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/generic-section.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/translation-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/mermaid-renderer.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/object-edit-dialog.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/dev-config-panel.tsx`
- Create: `features/al-app-factory/components/proposal-viewer/index.tsx`
- Delete: `features/al-app-factory/components/proposal-viewer.tsx`

This is the largest task. Extract each sub-component from the monolithic file into its own file. Each sub-component corresponds to a function in the original file (lines 495-1092).

- [ ] **Step 1: Create section-header.tsx**

Extract `SectionHeader` (original lines 495-506):

```tsx
// features/al-app-factory/components/proposal-viewer/section-header.tsx
import { Button } from "@/shared/components/ui/button";
import { Plus } from "lucide-react";

export function SectionHeader({ title, onAdd }: { title: string; onAdd?: () => void }) {
    return (
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-xl font-semibold text-white">{title}</h3>
            {onAdd && (
                <Button onClick={onAdd} size="sm" className="bg-cyan-600 hover:bg-cyan-700 text-white gap-2 shadow-lg shadow-cyan-900/20">
                    <Plus className="h-4 w-4" /> Add
                </Button>
            )}
        </div>
    );
}
```

- [ ] **Step 2: Create generic-section.tsx**

Extract `GenericSection` (original lines 508-549). Replace `any` props with proper types:

```tsx
// features/al-app-factory/components/proposal-viewer/generic-section.tsx
import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Edit2, LucideIcon } from "lucide-react";
import { SectionHeader } from "./section-header";
import type { ProposalObject } from "@/features/al-app-factory/types/blueprint";

interface GenericSectionProps {
    title: string;
    objects: ProposalObject[] | undefined;
    onAdd: () => void;
    onEdit: (obj: ProposalObject, index: number) => void;
    icon: LucideIcon;
}

export function GenericSection({ title, objects, onAdd, onEdit, icon: Icon }: GenericSectionProps) {
    // ... exact same JSX from original lines 509-548
}
```

- [ ] **Step 3: Create table-renderer.tsx, page-renderer.tsx, enum-renderer.tsx**

Extract `TableRenderer` (lines 551-630), `PageRenderer` (lines 632-657), `EnumRenderer` (lines 659-677) each into their own file. Each imports types from `@/features/al-app-factory/types/blueprint`.

- [ ] **Step 4: Create manifest-renderer.tsx**

Extract `ManifestRenderer` (lines 679-718).

- [ ] **Step 5: Create mermaid-renderer.tsx**

Extract `MermaidRenderer` (lines 720-770). Fix the duplicate `Window` interface declaration (lines 763-770 — remove the duplicate).

- [ ] **Step 6: Create object-edit-dialog.tsx**

Extract `ObjectEditDialog` (lines 772-971). Replace `any` props with proper types.

- [ ] **Step 7: Create translation-renderer.tsx**

Extract `TranslationRenderer` (lines 973-1091).

- [ ] **Step 8: Create dev-config-panel.tsx**

Extract the dev config panel JSX from the main ProposalViewer (lines 283-310) into its own component.

- [ ] **Step 9: Create index.tsx — the slim ProposalViewer orchestrator**

Rewrite `ProposalViewer` in `index.tsx` to import all sub-components. This file should contain only: the state, the handlers, the categories config, the sidebar, and the content area routing. Target: ~200 lines.

```tsx
// features/al-app-factory/components/proposal-viewer/index.tsx
"use client";

import { useState } from "react";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
// ... import sub-components
// ... import UI primitives

// Re-export types for backwards compat
export type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

interface ProposalViewerProps {
    blueprint: ProposalBlueprint;
    onUpdate?: (blueprint: ProposalBlueprint) => void;
    onDevelop?: () => void;
    onGenerateSpec?: () => void;
    onReject?: () => void;
}

export function ProposalViewer({ blueprint, onUpdate, onDevelop, onGenerateSpec, onReject }: ProposalViewerProps) {
    // ... state, handlers, categories, sidebar, routing
    // All sub-component rendering delegated to imports
}
```

- [ ] **Step 10: Update chat-interface.tsx import**

Change:
```typescript
import { ProposalViewer } from './proposal-viewer';
```
To:
```typescript
import { ProposalViewer } from './proposal-viewer/index';
```

- [ ] **Step 11: Delete the old monolithic proposal-viewer.tsx**

Remove `features/al-app-factory/components/proposal-viewer.tsx`.

- [ ] **Step 12: Verify the app compiles**

Run: `npm run build` or `npx next build`
Expected: No import errors, no type errors

- [ ] **Step 13: Commit**

```bash
git add features/al-app-factory/components/proposal-viewer/
git rm features/al-app-factory/components/proposal-viewer.tsx
git add features/al-app-factory/components/chat-interface.tsx
git commit -m "refactor: split proposal-viewer into 11 focused sub-components"
```

---

### Task 3: Add Session Persistence

**Files:**
- Create: `features/al-app-factory/lib/session-store.ts`
- Modify: `features/al-app-factory/components/chat-interface.tsx`

- [ ] **Step 1: Create session-store.ts**

```typescript
// features/al-app-factory/lib/session-store.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

const STORAGE_KEY = "al-app-factory-session";

interface FactorySession {
    messages: Array<{ role: string; content: string; type?: string; data?: any }>;
    proposal: ProposalBlueprint | null;
    generatedCode: string;
    repoUrl: string;
    updatedAt: string;
}

export function saveSession(session: FactorySession): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
        // localStorage full or unavailable — ignore
    }
}

export function loadSession(): FactorySession | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as FactorySession;
    } catch {
        return null;
    }
}

export function clearSession(): void {
    localStorage.removeItem(STORAGE_KEY);
}
```

- [ ] **Step 2: Wire persistence into chat-interface.tsx**

Add `useEffect` to load session on mount and save on state changes. At the top of the `ChatInterface` component, after state declarations:

```typescript
import { saveSession, loadSession, clearSession } from '@/features/al-app-factory/lib/session-store';

// Inside ChatInterface, after all useState declarations:
useEffect(() => {
    const session = loadSession();
    if (session) {
        setMessages(session.messages as Message[]);
        setProposal(session.proposal);
        setGeneratedCode(session.generatedCode);
        setRepoUrl(session.repoUrl);
    }
}, []);

useEffect(() => {
    saveSession({
        messages,
        proposal,
        generatedCode,
        repoUrl,
        updatedAt: new Date().toISOString(),
    });
}, [messages, proposal, generatedCode, repoUrl]);
```

Add a "New Session" button to the header that calls `clearSession()` and resets all state.

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/session-store.ts features/al-app-factory/components/chat-interface.tsx
git commit -m "feat: add session persistence so F5 doesn't lose work"
```

---

### Task 4: Fix Silent Error Handling

**Files:**
- Modify: `features/al-app-factory/components/chat-interface.tsx`
- Modify: `app/api/al-app-factory/generate/route.ts`
- Modify: `app/api/al-app-factory/create-app/route.ts`

- [ ] **Step 1: Fix chat-interface error handling**

In `handleSendMessage` (line 97), replace:
```typescript
if (!response.ok) throw new Error('Generation failed');
```
With:
```typescript
if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.error || `Server error (${response.status})`);
}
```

In the SSE parsing loop (line 205-207), replace:
```typescript
} catch (e) {
    // ignore parse error
}
```
With:
```typescript
} catch (e) {
    console.warn("Failed to parse SSE event:", line, e);
}
```

- [ ] **Step 2: Add request validation to generate route**

In `app/api/al-app-factory/generate/route.ts`, add validation at the top of the POST handler:

```typescript
const body = await req.json();
const { messages, mode, model, blueprint } = body;

if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: "messages array is required" }, { status: 400 });
}
if (!mode || !['consultant', 'proposal', 'code', 'refine'].includes(mode)) {
    return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
}
```

- [ ] **Step 3: Add request validation to create-app route**

In `app/api/al-app-factory/create-app/route.ts`, validate the blueprint:

```typescript
const { blueprint, modelId, context, skills, template } = body;

if (!blueprint || !blueprint.title) {
    sendLog('error', 'Invalid blueprint: title is required');
    controller.close();
    return;
}
```

- [ ] **Step 4: Remove artificial delays from create-app route**

Remove lines with `await new Promise(r => setTimeout(r, ...))` (lines 91, 95, 99, 102, 141) from the create-app route. These are purely cosmetic and slow down the flow.

- [ ] **Step 5: Commit**

```bash
git add features/al-app-factory/components/chat-interface.tsx app/api/al-app-factory/generate/route.ts app/api/al-app-factory/create-app/route.ts
git commit -m "fix: replace silent error swallowing with proper error handling and validation"
```

---

### Task 5: Implement Real Build Log Parsing

**Files:**
- Modify: `shared/lib/services/github-service.ts`
- Modify: `shared/lib/github/build-monitor.ts`

- [ ] **Step 1: Add downloadWorkflowLogs to github-service.ts**

Add method to `GitHubService` class:

```typescript
async downloadWorkflowLogs(owner: string, repo: string, runId: number): Promise<string> {
    const octokit = this.getOctokit();
    try {
        const { data } = await octokit.rest.actions.downloadWorkflowRunLogs({
            owner,
            repo,
            run_id: runId,
        });
        // data is an ArrayBuffer of a zip file
        // For now, we'll use the jobs API which returns log text directly
        const jobs = await octokit.rest.actions.listJobsForWorkflowRun({ owner, repo, run_id: runId });
        const failedJob = jobs.data.jobs.find(j => j.conclusion === 'failure');
        if (!failedJob) return '';
        
        const logResponse = await octokit.rest.actions.downloadJobLogsForWorkflowRun({
            owner,
            repo,
            job_id: failedJob.id,
        });
        return typeof logResponse.data === 'string' ? logResponse.data : '';
    } catch (e) {
        console.error('Failed to download workflow logs:', e);
        return '';
    }
}
```

- [ ] **Step 2: Replace mock error extraction in build-monitor.ts**

Replace the entire `checkBuild` method:

```typescript
async checkBuild(owner: string, repo: string): Promise<BuildStatus> {
    const run = await githubService.getLatestWorkflowRun(owner, repo);
    
    if (!run) {
        return { status: 'unknown', conclusion: null, runUrl: '', errors: [] };
    }

    const status: BuildStatus = {
        status: run.status || 'unknown',
        conclusion: run.conclusion || null,
        runUrl: run.html_url,
        errors: []
    };

    if (run.conclusion === 'failure') {
        const logs = await githubService.downloadWorkflowLogs(owner, repo, run.id);
        status.errors = this.parseCompilerErrors(logs);
    }

    return status;
}

private parseCompilerErrors(logs: string): string[] {
    if (!logs) return ['Build failed but logs could not be retrieved'];
    
    const errors: string[] = [];
    // Match AL compiler error format: file(line,col): error ALxxxx: message
    const pattern = /(.+?\.\w+)\((\d+),(\d+)\):\s*error\s+(AL\d+):\s*(.+)/g;
    let match;
    while ((match = pattern.exec(logs)) !== null) {
        errors.push(`${match[1]}(${match[2]},${match[3]}): error ${match[4]}: ${match[5]}`);
    }
    
    if (errors.length === 0 && logs.includes('error')) {
        // Fallback: grab any line with "error" that looks relevant
        const lines = logs.split('\n').filter(l => /error/i.test(l) && !l.includes('##['));
        errors.push(...lines.slice(0, 10));
    }
    
    return errors.length > 0 ? errors : ['Build failed — check GitHub Actions logs for details'];
}
```

- [ ] **Step 3: Commit**

```bash
git add shared/lib/services/github-service.ts shared/lib/github/build-monitor.ts
git commit -m "feat: implement real build log download and AL compiler error parsing"
```

---

### Task 6: Fix Automator to Create PRs Instead of Direct Main Commits

**Files:**
- Modify: `shared/lib/services/github-service.ts`
- Modify: `app/api/al-app-factory/automator/route.ts`

- [ ] **Step 1: Add createBranch and createPullRequest to github-service.ts**

Add to `GitHubService` class:

```typescript
async createBranch(owner: string, repo: string, branchName: string): Promise<void> {
    const octokit = this.getOctokit();
    const { data: ref } = await octokit.rest.git.getRef({ owner, repo, ref: 'heads/main' });
    await octokit.rest.git.createRef({
        owner,
        repo,
        ref: `refs/heads/${branchName}`,
        sha: ref.object.sha,
    });
}

async createPullRequest(owner: string, repo: string, title: string, body: string, head: string, base: string = 'main') {
    const octokit = this.getOctokit();
    const { data } = await octokit.rest.pulls.create({ owner, repo, title, body, head, base });
    return data;
}

async pushFilesToBranch(owner: string, repo: string, branch: string, files: Array<{ path: string; content: string }>, message: string) {
    const octokit = this.getOctokit();
    for (const file of files) {
        // Get existing file SHA if it exists (needed for updates)
        let sha: string | undefined;
        try {
            const { data } = await octokit.rest.repos.getContent({ owner, repo, path: file.path, ref: branch });
            if (!Array.isArray(data) && data.type === 'file') sha = data.sha;
        } catch { /* file doesn't exist yet */ }

        await octokit.rest.repos.createOrUpdateFileContents({
            owner, repo,
            path: file.path,
            message: `${message} - ${file.path}`,
            content: Buffer.from(file.content).toString('base64'),
            branch,
            ...(sha ? { sha } : {}),
        });
    }
}
```

- [ ] **Step 2: Update automator route to use PR flow**

In `app/api/al-app-factory/automator/route.ts`, replace the fix application section (around line 43-53):

```typescript
// 3. Apply Fixes via PR
const branchName = `fix/auto-${Date.now()}`;
await githubService.createBranch(owner, repo, branchName);

const filesToPush = analysis.fixes.map((f: any) => ({
    path: f.error.file,
    content: f.suggestion,
}));

await githubService.pushFilesToBranch(owner, repo, branchName, filesToPush, "Auto-fix by Debug Agent");

const pr = await githubService.createPullRequest(
    owner, repo,
    `fix: auto-fix build errors (${analysis.fixes.length} files)`,
    `## Auto-Fix by Debug Agent\n\nFixed ${analysis.fixes.length} compiler error(s).\n\n${analysis.fixes.map((f: any) => `- \`${f.error.code}\` in \`${f.error.file}\``).join('\n')}`,
    branchName
);

return NextResponse.json({
    status: "fix_proposed",
    prUrl: pr.html_url,
    prNumber: pr.number,
    files_patched: filesToPush.length,
    analysis
});
```

- [ ] **Step 3: Commit**

```bash
git add shared/lib/services/github-service.ts app/api/al-app-factory/automator/route.ts
git commit -m "fix: automator creates PRs instead of committing directly to main"
```

---

## Phase 2: Important

### Task 7: Fix al-generator.ts

**Files:**
- Modify: `features/al-app-factory/lib/al-generator.ts`

- [ ] **Step 1: Replace hardcoded values with proper generation**

Replace the `generate` method. Key changes:
- Generate a real UUID for app ID (use `crypto.randomUUID()`)
- Use blueprint's `appManifest` values if available, fallback to defaults
- Fix page ID calculation to avoid collisions (use a running counter)
- Generate codeunits, enums, extensions — not just tables and pages

```typescript
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export interface GeneratedFile {
    path: string;
    content: string;
}

const DEFAULT_ID_START = 50100;

export class ALGenerator {
    static generate(blueprint: ProposalBlueprint): GeneratedFile[] {
        const files: GeneratedFile[] = [];
        let nextId = DEFAULT_ID_START;

        const manifest = blueprint.appManifest;
        const appId = manifest?.id || crypto.randomUUID();
        const appName = manifest?.name || blueprint.title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
        const publisher = manifest?.publisher || "RSM Ebner Stolz";
        const version = manifest?.version || "1.0.0.0";
        const runtime = manifest?.runtime || "14.0";

        // 1. App.json
        files.push({
            path: 'app.json',
            content: JSON.stringify({
                id: appId,
                name: appName,
                publisher,
                version,
                runtime,
                dependencies: (blueprint.dependencies || []).map(d => ({
                    id: d.id, name: d.name, publisher: d.publisher, version: d.version
                })),
                application: "24.0.0.0",
                platform: "24.0.0.0",
            }, null, 4)
        });

        // 2. Tables
        if (blueprint.tables) {
            for (const table of blueprint.tables) {
                const id = table.id || nextId++;
                const safeName = table.name.replace(/\s+/g, '');
                files.push({
                    path: `src/tables/${safeName}.Table.al`,
                    content: generateTableAL(table, id),
                });
            }
        }

        // 3. Pages
        if (blueprint.pages) {
            for (const page of blueprint.pages) {
                const id = nextId++;
                const safeName = page.name.replace(/\s+/g, '');
                files.push({
                    path: `src/pages/${safeName}.Page.al`,
                    content: generatePageAL(page, id),
                });
            }
        }

        // 4. Enums
        if (blueprint.enums) {
            for (const en of blueprint.enums) {
                const id = nextId++;
                const safeName = en.name.replace(/\s+/g, '');
                files.push({
                    path: `src/enums/${safeName}.Enum.al`,
                    content: generateEnumAL(en, id),
                });
            }
        }

        // 5. Codeunits
        if (blueprint.codeunits) {
            for (const cu of blueprint.codeunits) {
                const id = cu.id ? Number(cu.id) : nextId++;
                const safeName = cu.name.replace(/\s+/g, '');
                files.push({
                    path: `src/codeunits/${safeName}.Codeunit.al`,
                    content: `codeunit ${id} "${cu.name}"\n{\n    /// <summary>\n    /// ${cu.description || cu.name}\n    /// </summary>\n}`,
                });
            }
        }

        return files;
    }

    // ... keep generateSpec as-is
}

function generateTableAL(table: { name: string; fields: any[]; keys: string[] }, id: number): string {
    const fields = table.fields.map((f, i) =>
        `        field(${i + 1}; "${f.name}"; ${f.type})\n        {\n            Caption = '${f.caption}';\n        }`
    ).join('\n');

    return `table ${id} "${table.name}"
{
    DataClassification = CustomerContent;
    Caption = '${table.name}';

    fields
    {
${fields}
    }

    keys
    {
        key(PK; ${table.keys.map(k => `"${k}"`).join(', ')}) { Clustered = true; }
    }
}`;
}

function generatePageAL(page: { name: string; type: string; sourceTable: string }, id: number): string {
    return `page ${id} "${page.name}"
{
    PageType = ${page.type};
    SourceTable = "${page.sourceTable}";
    Caption = '${page.name}';

    layout
    {
        area(Content)
        {
            group(General)
            {
                // Fields from source table
            }
        }
    }
}`;
}

function generateEnumAL(en: { name: string; values: string[] }, id: number): string {
    const values = en.values.map((v, i) =>
        `    value(${i}; "${v}") { Caption = '${v}'; }`
    ).join('\n');

    return `enum ${id} "${en.name}"
{
    Extensible = true;
    Caption = '${en.name}';

${values}
}`;
}
```

- [ ] **Step 2: Commit**

```bash
git add features/al-app-factory/lib/al-generator.ts
git commit -m "fix: al-generator uses real UUIDs, manifest values, and running ID counter"
```

---

### Task 8: Wire Up Debug Agent Knowledge Search

**Files:**
- Modify: `features/agents/lib/specialized/debug-agent.ts`

- [ ] **Step 1: Replace stub with actual knowledge base search**

Check if `searchCodebase` exists. If not, use a simpler approach — fetch relevant files from the repo:

```typescript
// Replace line 43-44:
// const knowledge = ""; // Placeholder
// With:
let knowledge = "";
try {
    // Search the repo for the failing file's content
    const { githubService } = await import("@/shared/lib/services/github-service");
    const octokit = (githubService as any).getOctokit();
    const { data } = await octokit.rest.repos.getContent({
        owner, repo, path: error.file
    });
    if (!Array.isArray(data) && data.type === 'file') {
        knowledge = Buffer.from(data.content, 'base64').toString('utf-8');
    }
} catch {
    // File not found or access error — continue without context
}
```

This gives the LLM the actual file content to work with when generating a fix.

- [ ] **Step 2: Remove mock fallback in parseErrors**

Remove the `"Mock Error"` fallback (lines 128-135) and replace with a generic parser:

```typescript
} else {
    // Unparseable error — pass through as-is
    parsed.push({
        file: "unknown",
        line: 0,
        code: "UNKNOWN",
        message: raw.trim()
    });
}
```

- [ ] **Step 3: Commit**

```bash
git add features/agents/lib/specialized/debug-agent.ts
git commit -m "feat: debug agent fetches actual file content for context, removes mock stubs"
```

---

### Task 9: Add Blueprint Validation

**Files:**
- Create: `features/al-app-factory/lib/validate-blueprint.ts`
- Modify: `features/al-app-factory/components/chat-interface.tsx`

- [ ] **Step 1: Create validate-blueprint.ts**

```typescript
// features/al-app-factory/lib/validate-blueprint.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export interface ValidationError {
    field: string;
    message: string;
}

export function validateBlueprint(bp: ProposalBlueprint): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!bp.title?.trim()) {
        errors.push({ field: "title", message: "Blueprint title is required" });
    }

    // Check for duplicate table IDs
    const tableIds = (bp.tables || []).map(t => t.id);
    const duplicateIds = tableIds.filter((id, i) => tableIds.indexOf(id) !== i);
    if (duplicateIds.length > 0) {
        errors.push({ field: "tables", message: `Duplicate table IDs: ${[...new Set(duplicateIds)].join(', ')}` });
    }

    // Check pages have sourceTable
    for (const page of bp.pages || []) {
        if (!page.sourceTable?.trim()) {
            errors.push({ field: `pages.${page.name}`, message: `Page "${page.name}" has no sourceTable` });
        }
    }

    // Check tables have at least one field
    for (const table of bp.tables || []) {
        if (!table.fields || table.fields.length === 0) {
            errors.push({ field: `tables.${table.name}`, message: `Table "${table.name}" has no fields` });
        }
    }

    return errors;
}
```

- [ ] **Step 2: Call validation before development**

In `chat-interface.tsx`, in `handleDevelopApp`, before the fetch call:

```typescript
import { validateBlueprint } from '@/features/al-app-factory/lib/validate-blueprint';

// Inside handleDevelopApp, before the fetch:
const validationErrors = validateBlueprint(proposal);
if (validationErrors.length > 0) {
    const errorList = validationErrors.map(e => `- ${e.message}`).join('\n');
    setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Blueprint has issues that need to be fixed first:\n${errorList}`,
    }]);
    return;
}
```

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/lib/validate-blueprint.ts features/al-app-factory/components/chat-interface.tsx
git commit -m "feat: validate blueprint before code generation"
```

---

### Task 10: Remove Hardcoded Branding and Fix Type Safety in chat-interface

**Files:**
- Modify: `features/al-app-factory/components/chat-interface.tsx`

- [ ] **Step 1: Fix hardcoded values**

Replace line 256 `"Powered by Claude & AgentNexus"` with the actual model name:
```tsx
<p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400/70 font-bold">
    Model: {config.model}
</p>
```

Replace line 382 `"Claude Code Active"` with dynamic status:
```tsx
<span className="ml-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/10 text-[10px] text-cyan-400 animate-pulse border border-cyan-500/20">
    Build {buildStatus}
</span>
```

- [ ] **Step 2: Fix type safety**

Replace `const [proposal, setProposal] = useState<any>(null)` (line 40) with:
```typescript
const [proposal, setProposal] = useState<ProposalBlueprint | null>(null);
```

Add import:
```typescript
import type { ProposalBlueprint } from '@/features/al-app-factory/types/blueprint';
```

- [ ] **Step 3: Prevent double-click on Develop button**

Add a guard at the start of `handleDevelopApp`:
```typescript
const handleDevelopApp = async () => {
    if (isLoading || showTerminal) return; // prevent double-starts
    // ... rest of function
};
```

- [ ] **Step 4: Commit**

```bash
git add features/al-app-factory/components/chat-interface.tsx
git commit -m "fix: remove hardcoded branding, improve type safety, prevent double-starts"
```

---

## Phase 3: Nice-to-Have

### Task 11: Optimize Mermaid Loading

**Files:**
- Modify: `features/al-app-factory/components/proposal-viewer/mermaid-renderer.tsx`

- [ ] **Step 1: Load Mermaid once, not per render**

Replace CDN script injection with a singleton pattern:

```tsx
let mermaidLoaded = false;
let mermaidLoadPromise: Promise<void> | null = null;

function loadMermaid(): Promise<void> {
    if (mermaidLoaded) return Promise.resolve();
    if (mermaidLoadPromise) return mermaidLoadPromise;

    mermaidLoadPromise = new Promise((resolve) => {
        if (window.mermaid) {
            mermaidLoaded = true;
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = "https://cdn.jsdelivr.net/npm/mermaid/dist/mermaid.min.js";
        script.onload = () => {
            window.mermaid.initialize({ startOnLoad: false, theme: 'dark' });
            mermaidLoaded = true;
            resolve();
        };
        document.body.appendChild(script);
    });

    return mermaidLoadPromise;
}
```

- [ ] **Step 2: Remove duplicate Window interface declaration**

Delete the second `interface Window { mermaid: any; }` block.

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/components/proposal-viewer/mermaid-renderer.tsx
git commit -m "perf: load Mermaid library once instead of per-render"
```

---

### Task 12: Add Export/Import for Blueprints

**Files:**
- Modify: `features/al-app-factory/components/proposal-viewer/index.tsx`

- [ ] **Step 1: Add Export button**

In the ProposalViewer header, next to the "Develop App" button, add:

```tsx
<Button
    variant="outline"
    size="sm"
    onClick={() => {
        const json = JSON.stringify(blueprint, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${blueprint.title.replace(/\s+/g, '-').toLowerCase()}-blueprint.json`;
        a.click();
        URL.revokeObjectURL(url);
    }}
    className="border-white/10 text-gray-400 hover:text-white"
>
    Export
</Button>
```

- [ ] **Step 2: Add Import button**

```tsx
<Button
    variant="outline"
    size="sm"
    onClick={() => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file || !onUpdate) return;
            const text = await file.text();
            try {
                const imported = JSON.parse(text) as ProposalBlueprint;
                if (!imported.title) throw new Error('Invalid blueprint');
                onUpdate(imported);
            } catch {
                alert('Invalid blueprint file');
            }
        };
        input.click();
    }}
    className="border-white/10 text-gray-400 hover:text-white"
>
    Import
</Button>
```

- [ ] **Step 3: Commit**

```bash
git add features/al-app-factory/components/proposal-viewer/index.tsx
git commit -m "feat: add blueprint export/import buttons"
```
