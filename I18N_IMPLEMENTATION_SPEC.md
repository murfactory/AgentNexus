# I18N Implementation Specification for RSM Solution Nexus

This document provides a detailed plan and technical requirements for implementing multi-language support (English/German) using `next-intl` in the Next.js App Router environment.

## Technical Requirements

- **Library**: `next-intl` (latest version)
- **Routing**: URL-based locales (`/[locale]/...`)
- **Default Locale**: `de`
- **Supported Locales**: `de`, `en`

## Structural Changes

### 1. App Directory Refactor

Move all existing routes from `app/*` into `app/[locale]/`:

```text
app/
├── [locale]/
│   ├── layout.tsx          ← NextIntlClientProvider + locale param
│   ├── page.tsx            ← Landing Page
│   ├── workspace/page.tsx
│   ├── chat/page.tsx
│   ├── devops/page.tsx
│   ├── dev-board/page.tsx
│   ├── agents/page.tsx
│   ├── factory/page.tsx
│   ├── knowledge/page.tsx
│   ├── settings/page.tsx
│   ├── admin/page.tsx
│   └── doc-generator/page.tsx
├── api/                    ← API routes stay outside [locale]
└── layout.tsx              ← Root layout (html, body only)
```

The `app/[locale]/layout.tsx` must:

- Accept `params: { locale: string }`
- Call `setRequestLocale(locale)` for static rendering support
- Wrap children with `NextIntlClientProvider` passing `locale` and `messages`

### 2. Middleware

Update `middleware.ts` to chain `next-auth` and `next-intl` in the correct order:

```typescript
import createMiddleware from 'next-intl/middleware';
import { auth } from '@/auth';
import { routing } from '@/i18n/routing';

const intlMiddleware = createMiddleware(routing);

export default auth((req) => {
  // 1. Auth check first — unauthenticated users get redirected to sign-in
  if (!req.auth && !req.nextUrl.pathname.includes('/api/auth')) {
    const signInUrl = new URL('/api/auth/signin', req.url);
    return Response.redirect(signInUrl);
  }

  // 2. Authenticated users get locale routing
  return intlMiddleware(req);
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
```

**Flow**: Request → Auth check → if authenticated → Locale detection → Route to `/[locale]/...`

Locale detection priority:

1. URL prefix (`/en/...`, `/de/...`)
2. `NEXT_LOCALE` cookie (set by LanguageSwitcher)
3. `Accept-Language` header
4. Default: `de`

### 3. Configuration Files

#### `i18n/routing.ts`

Defines locales and routing strategy using `next-intl/routing`:

```typescript
import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['de', 'en'],
  defaultLocale: 'de',
});
```

#### `i18n/request.ts`

Server-side message loader:

```typescript
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  let locale = await requestLocale;
  if (!locale || !routing.locales.includes(locale as any)) {
    locale = routing.defaultLocale;
  }

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
```

#### `i18n/navigation.ts`

Localized navigation helpers:

```typescript
import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

export const { Link, redirect, usePathname, useRouter } = createNavigation(routing);
```

### 4. next.config.ts Update

```typescript
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    serverActions: {
      bodySizeLimit: '1gb',
    },
    proxyClientMaxBodySize: '1gb',
  },
};

export default withNextIntl(nextConfig);
```

## UI Components

### LanguageSwitcher

A toggle in the Header (near UserBadge) that switches between "DE" and "EN".

**Behavior**:

- Uses `useRouter` and `usePathname` from `i18n/navigation.ts`
- On click: calls `router.replace(pathname, { locale: newLocale })`
- `next-intl` automatically sets the `NEXT_LOCALE` cookie, so the choice persists across sessions
- No extra cookie/session logic needed — this is handled by the middleware

**Location**: `shared/components/language-switcher.tsx`, rendered in the header next to UserBadge.

## Translation Keys

### Message File Structure

Both `messages/de.json` and `messages/en.json` follow this structure. All keys must exist in both files.

### Common / Navigation

| Key | DE | EN |
| --- | --- | --- |
| `Common.SignOut` | Abmelden | Sign Out |
| `Common.ManageUsers` | Benutzer verwalten | Manage Users |
| `Common.ConfigureSystem` | System konfigurieren | Configure System |
| `Common.SignedInAs` | Angemeldet als | Signed in as |
| `Common.AzureConnected` | Azure verbunden | Azure Connected |
| `Common.LoadingDashboard` | Lade Dashboard... | Loading Dashboard... |
| `Common.BackToHome` | Zurück zur Startseite | Back to Home |
| `Common.NoModulesUnlocked` | Keine Module freigeschaltet | No modules unlocked |
| `Common.ContactAdmin` | Bitte wende dich an einen Administrator, um Zugang zu erhalten. | Please contact an administrator to get access. |

### Landing Page / Tiles

Already complete in `messages/de.json` and `messages/en.json` — 8 tiles (workspace, chat, devops, factory, knowledge, agents, devBoard, docGenerator) each with `title`, `description`, `cta`.

### Landing Page — Additional

| Key | DE | EN |
| --- | --- | --- |
| `Landing.title` | RSM Solution Nexus | RSM Solution Nexus |
| `Landing.subtitle` | Das Betriebssystem für Digital Solutions. Orchestrierung von Code, DevOps und Intelligenz. | The Operating System for Digital Solutions. Orchestrating Code, DevOps, and Intelligence. |
| `Landing.footer` | RSM Solution Nexus v1.3 • Digital Solutions | RSM Solution Nexus v1.3 • Digital Solutions |

### Workspace

| Key | DE | EN |
| --- | --- | --- |
| `Workspace.tabs.tasks` | Aufgaben | Tasks |
| `Workspace.tabs.notes` | Notizen | Notes |
| `Workspace.tabs.projects` | Projekte | Projects |
| `Workspace.tabs.timeTracking` | Zeiterfassung | Time Tracking |
| `Workspace.tabs.dashboard` | Dashboard | Dashboard |
| `Workspace.tabs.team` | Team & Kapazität | Team & Capacity |

### Chat / AL-App Factory

| Key | DE | EN |
| --- | --- | --- |
| `Chat.title` | App Factory | App Factory |
| `Chat.newChat` | Neuer Chat | New Chat |
| `Chat.recent` | Zuletzt | Recent |
| `Chat.greeting` | Hallo! Ich bin Ihr Business Central Architekt. Was für eine Lösung bauen wir heute? | Hello! I'm your Business Central Architect. What kind of solution are we building today? |
| `Chat.proposalCreated` | Ich habe einen technischen Vorschlag basierend auf Ihren Anforderungen erstellt. Prüfen Sie ihn im Panel. | I've created a technical proposal based on your requirements. Review it in the panel. |
| `Chat.building` | Wird erstellt... | Building... |
| `Chat.error` | Bei der Verarbeitung Ihrer Anfrage ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut. | I encountered an error while processing your request. Please try again. |
| `Chat.selectModel` | KI-Modell auswählen | Select AI Model |

### Hero Section

| Key | DE | EN |
| --- | --- | --- |
| `Hero.heading` | Business Central Apps erstellen. Sofort. Native AL. | Build Business Central Apps. Instantly. Native AL. |
| `Hero.subtitle` | Idee → Chat → Fertige App | Idea → Chat → Ready-to-Deploy App |

### DevOps

| Key | DE | EN |
| --- | --- | --- |
| `DevOps.title` | DevOps Management | DevOps Management |
| `DevOps.subtitle` | Work Items klonen und Projektvorlagen verwalten. | Clone work items and manage project templates. |

### Dev Board

| Key | DE | EN |
| --- | --- | --- |
| `DevBoard.title` | Dev Board | Dev Board |
| `DevBoard.subtitle` | Kanban Board mit DevOps-Integration und Claude Code Automatisierung. | Kanban Board with DevOps integration and Claude Code automation. |

### Admin Panel

| Key | DE | EN |
| --- | --- | --- |
| `Admin.userManagement` | Benutzerverwaltung | User Management |
| `Admin.loadingUsers` | Lade Benutzer... | Loading users... |
| `Admin.noUsersFound` | Keine Benutzer gefunden | No users found |
| `Admin.lastLogin` | Letzter Login | Last Login |
| `Admin.role` | Rolle | Role |
| `Admin.roles.admin` | Admin | Admin |
| `Admin.roles.manager` | Manager | Manager |
| `Admin.roles.employee` | Mitarbeiter | Employee |

### Swarm / Factory

| Key | DE | EN |
| --- | --- | --- |
| `Swarm.title` | Swarm Command Center | Swarm Command Center |
| `Swarm.subtitle` | Multi-Agent Orchestrierung mit koordinierten KI-Teams | Multi-agent orchestration with coordinated AI teams |
| `Swarm.backToMain` | Zurück zum Hauptmenü | Back to Main Menu |
| `Swarm.missionType` | Missions-Typ | Mission Type |
| `Swarm.swarmName` | Swarm Name | Swarm Name |
| `Swarm.mission` | Mission | Mission |
| `Swarm.types.coding` | Coding | Coding |
| `Swarm.types.codingDesc` | Code schreiben, Repos bearbeiten, Features implementieren | Write code, edit repos, implement features |
| `Swarm.types.research` | Recherche & Dokumente | Research & Docs |
| `Swarm.types.researchDesc` | Web-Recherche, Dokumente erstellen, Analysen, Reports | Web research, create documents, analyses, reports |
| `Swarm.types.general` | Allgemein | General |
| `Swarm.types.generalDesc` | Kombination aus allem – flexibel einsetzbar | Combination of everything – flexibly deployable |
| `Swarm.confirmDelete` | Swarm Workspace wirklich löschen? | Really delete Swarm Workspace? |
| `Swarm.timeAgo.justNow` | gerade eben | just now |
| `Swarm.timeAgo.minutes` | vor {count}m | {count}m ago |
| `Swarm.timeAgo.hours` | vor {count}h | {count}h ago |
| `Swarm.timeAgo.days` | vor {count}d | {count}d ago |

## Implementation Order

1. **Install & Configure**: `npm install next-intl`, update `next.config.ts`, create `i18n/` files
2. **Middleware**: Update `middleware.ts` with auth + intl chaining
3. **App Refactor**: Move routes into `app/[locale]/`, update layouts
4. **Landing Page**: Wire up existing `messages/*.json` with `useTranslations()`
5. **LanguageSwitcher**: Build and add to header
6. **Expand Messages**: Add all missing keys from tables above to both JSON files
7. **Feature Pages**: Replace hardcoded strings in workspace, chat, devops, dev-board, agents, swarm, admin, knowledge, doc-generator
8. **Test**: Verify both locales render correctly, cookie persistence works, auth flow unaffected

## Files to Create

- `i18n/routing.ts`
- `i18n/request.ts`
- `i18n/navigation.ts`
- `shared/components/language-switcher.tsx`

## Files to Update

- `next.config.ts`
- `middleware.ts`
- `app/layout.tsx` → split into root + `app/[locale]/layout.tsx`
- `app/page.tsx` → move to `app/[locale]/page.tsx`
- All route pages → move into `app/[locale]/`
- `features/landing/components/landing-page.tsx`
- `features/landing/components/hero-section.tsx`
- `features/landing/components/admin-panel.tsx`
- `shared/components/user-menu.tsx`
- `features/workspace/components/*`
- `features/chat/components/chat-interface.tsx`
- `features/devops/components/*`
- `features/swarm/components/setup-wizard.tsx`
- `features/swarm/components/workspace-list.tsx`
- `messages/de.json`
- `messages/en.json`
