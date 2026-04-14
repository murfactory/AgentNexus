# AL-App Factory Restructuring

**Date:** 2026-04-14
**Type:** Restructuring (no new functionality)
**Goal:** Move all AL-App Factory code into a single `features/al-app-factory/` directory, following the existing project convention where feature name matches across `features/`, `app/[locale]/`, and `app/api/`.

## Current State

AL-App Factory code is scattered across:

- `features/chat/` — UI components + lib (generator, parser, prompts)
- `app/[locale]/chat/` — Page route
- `app/api/factory/` — API routes (create-app, automator, execute)
- `app/api/generate/` — AI completion route (only used by AL-App Factory)

Additionally, `features/chat/lib/prompts.ts` contains `getBRDSystemPrompt` and `getSVDSystemPrompt` which belong to the doc-generator feature.

## Target Structure

### Feature Directory

```
features/al-app-factory/
├── components/
│   ├── chat-interface.tsx
│   ├── proposal-viewer.tsx
│   ├── blueprint-editor.tsx
│   └── solution-blueprint.tsx
└── lib/
    ├── al-generator.ts
    ├── al-parser.ts
    └── prompts.ts              (without BRD/SVD prompts)
```

### Routes

```
app/[locale]/al-app-factory/page.tsx

app/api/al-app-factory/
├── create-app/route.ts
├── automator/route.ts
└── generate/route.ts
```

### Doc-Generator Prompt Migration

Move `getBRDSystemPrompt` and `getSVDSystemPrompt` from `features/chat/lib/prompts.ts` to `features/doc-generator/lib/prompts.ts`.

## Deletions

- `features/chat/` — entirely replaced by `features/al-app-factory/`
- `app/[locale]/chat/` — replaced by `app/[locale]/al-app-factory/`
- `app/api/factory/` — replaced by `app/api/al-app-factory/` (includes dead `execute/` route from deleted node editor)
- `app/api/generate/` — replaced by `app/api/al-app-factory/generate/`

## Import Updates Required

1. All `@/features/chat/` imports → `@/features/al-app-factory/`
2. All client-side `/api/generate` fetch calls → `/api/al-app-factory/generate`
3. All client-side `/api/factory/create-app` fetch calls → `/api/al-app-factory/create-app`
4. `app/api/doc-generator/route.ts` imports BRD/SVD prompts from `@/features/doc-generator/lib/prompts`
5. Landing page / tile config / navigation: `chat` key → `al-app-factory`
