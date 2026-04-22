# Consistent Top-Bar & Page-Layout Contract

**Status:** Approved 2026-04-22
**Owner:** Jonas
**Scope:** App-weites UI-Pattern für Header, Back-Navigation, Settings-Zugang und Content-Breite. Fundament, an das sich alle künftigen Pages halten.

## Problem

Pages und Subpages bauen aktuell jeweils eigene Header, Back-Buttons, Settings-Links und Container-Breiten. Das Resultat:

- **Settings-Buttons** sitzen pro Feature an unterschiedlichen Positionen ([workspace](app/[locale]/workspace/page.tsx#L47), [knowledge](app/[locale]/knowledge/page.tsx#L462), [devops](app/[locale]/devops/page.tsx#L31), [dev-board](app/[locale]/dev-board/page.tsx#L31), [al-app-factory](app/[locale]/al-app-factory/page.tsx#L166), [agents](app/[locale]/agents/page.tsx#L403), [landing](features/landing/components/landing-page.tsx#L74)). Auf `admin`, `diagram-generator`, `factory`, `doc-generator` fehlen sie ganz.
- **Back-Button** existiert nur auf [settings](app/[locale]/settings/page.tsx#L99) (mit Query-Param `from=`) und als Breadcrumb auf [customer/[slug]](app/[locale]/knowledge/customer/[slug]/page.tsx#L97) — sonst nirgendwo.
- **Content-Breite** wird pro Page mit unterschiedlichen `max-w-*`-Klassen begrenzt (`max-w-4xl`, `max-w-6xl`, `max-w-7xl`, `max-w-[1800px]`).
- **Inkonsistente URLs**: `/knowledge/customers` (Plural-Liste) vs. `/knowledge/customer/[slug]` (Singular-Detail) verhindern automatische Parent-Route-Ableitung.

## Lösung

Eine zentrale `TopBar` regelt Back, Title, Settings und User-Anzeige für die ganze App. Pages bekommen keine eigenen Header-Aktionen mehr. Pages dürfen die volle Seitenbreite nutzen. URLs werden auf Plural vereinheitlicht, damit Parent-Route per URL-Stripping deterministisch ableitbar ist.

## Architektur

### TopBar-Layout

```
┌─────────────────────────────────────────────────────────────────┐
│ ← Zurück    [Page-Titel]              ⚙ Einrichtung   👤 User  │  h-14, sticky
├─────────────────────────────────────────────────────────────────┤
│                  Page-Content (volle Breite)                     │  <main> ohne max-w
└─────────────────────────────────────────────────────────────────┘
```

Slots von links nach rechts:

1. **Back-Button** (links): Pfeil-Icon + „Zurück". Wird ausgeblendet, wenn die aktuelle Route die Locale-Root ist (`/de`, `/en`).
2. **Page-Titel** (Mitte, optional): von der Page über `usePageTitle("...")` setzbar. Default leer.
3. **Settings-Button** (rechts vor User): Zahnrad-Icon + „Einrichtung". Nur sichtbar bei `session.user.role === "admin"`. Linkt auf `/[locale]/settings`.
4. **User-Badge** (ganz rechts): bestehender `UserMenu` mit Avatar, Name, Email, Sign-out.

### Komponenten

| Datei | Rolle |
|---|---|
| `shared/components/top-bar.tsx` | Server-Component, layoutet die vier Slots, lädt `session` einmal via `auth()` und reicht `role` an Client-Children. |
| `shared/components/top-bar-back-button.tsx` | Client-Component. Liest `usePathname()`, berechnet Parent per Segment-Stripping, rendert `<Link>` oder `null`. |
| `shared/components/top-bar-settings-button.tsx` | Client-Component, kriegt `isAdmin: boolean` als Prop, rendert `<Link>` oder `null`. |
| `shared/components/page-title.tsx` | Mini-Context (`PageTitleProvider` + `usePageTitle(title)` Hook). Provider sitzt im Locale-Layout, Pages setzen ihren Titel via Hook in `useEffect`. |
| `shared/components/user-badge.tsx` | unverändert, wird nur im neuen TopBar-Layout positioniert. |

### Parent-Route-Ableitung

Algorithmus in `top-bar-back-button.tsx`:

```
pathname = /de/knowledge/customers/acme
segments = ["de", "knowledge", "customers", "acme"]
parent   = /de/knowledge/customers
```

Regeln:
- Locale-Segment (`de`/`en`) ist nie wegoptimierbar — es bleibt als Root erhalten.
- Pathname mit ≤ 2 Segmenten (`/de` oder `/en`) → kein Back-Button.
- Andernfalls: das letzte Segment abschneiden, Rest als Parent verwenden.

Damit das funktioniert, müssen alle URLs konsistent gebaut sein (Plural-Listen + Plural-Detail).

### URL-Vereinheitlichung

Eine einzige Bestandsänderung: **`/knowledge/customer/[slug]` → `/knowledge/customers/[slug]`**.

Konkret:
- Ordner-Rename: `app/[locale]/knowledge/customer/` → `app/[locale]/knowledge/customers/[slug]/` (Liste + Detail liegen dann im selben Ordner).
- Link-Updates in [CustomerCard.tsx:9](features/knowledge/components/customer/CustomerCard.tsx#L9) und [card-detail-drawer.tsx:206](features/dev-board/components/card-detail-drawer.tsx#L206).
- Redirect für alte URL via `next.config.ts` `redirects()`-Block: `/{locale}/knowledge/customer/:slug` → 308 → `/{locale}/knowledge/customers/:slug`. Schützt externe Links und Bookmarks.

### Content-Breite

- `app/[locale]/layout.tsx`: `<div className="flex flex-1 flex-col">{children}</div>` bleibt unverändert (kein `max-w`).
- Alle Pages entfernen ihre Wrapper-Container mit `max-w-4xl mx-auto` / `max-w-6xl mx-auto` / `max-w-7xl mx-auto`. Padding (`p-6` o.ä.) bleibt erhalten.
- Pages dürfen interne Sub-Blocks weiterhin selbst constrainen, wenn das inhaltlich Sinn ergibt (z.B. ein Settings-Formular). Aber keine Outer-Wrapper, die die ganze Page einklemmen.

### Per-Page Cleanup

Aus folgenden Pages werden Settings-Buttons entfernt (TopBar übernimmt):

- [workspace/page.tsx:47](app/[locale]/workspace/page.tsx#L47)
- [knowledge/page.tsx:462](app/[locale]/knowledge/page.tsx#L462)
- [devops/page.tsx:31](app/[locale]/devops/page.tsx#L31)
- [dev-board/page.tsx:31](app/[locale]/dev-board/page.tsx#L31)
- [al-app-factory/page.tsx:166](app/[locale]/al-app-factory/page.tsx#L166)
- [agents/page.tsx:403](app/[locale]/agents/page.tsx#L403)
- [landing-page.tsx:74](features/landing/components/landing-page.tsx#L74)

Aus [settings/page.tsx](app/[locale]/settings/page.tsx) wird der eigene Back-Button entfernt — TopBar deckt das ab. Der `?from=`-Query-Param wird obsolet.

Auf [customer/[slug]/page.tsx](app/[locale]/knowledge/customer/[slug]/page.tsx) wird das Breadcrumb auf das Page-Title-Pattern reduziert (TopBar zeigt „Zurück", Page setzt nur ihren Titel).

## Page-Layout-Contract (für künftige Pages)

Wird im [CLAUDE.md](CLAUDE.md) als verbindliches Pattern dokumentiert:

> **Pages dürfen keinen eigenen Header mit Back- oder Settings-Button rendern.**
> Diese werden global von `shared/components/top-bar.tsx` bereitgestellt.
>
> **Pages dürfen ihren Titel über `usePageTitle("...")` setzen.** Der Hook gehört in den Page-Component und wird einmal beim Mount aufgerufen.
>
> **Pages dürfen keinen Outer-Wrapper mit `max-w-*` haben.** Volle Breite ist Default. Interne Sub-Blocks dürfen sich selbst begrenzen.
>
> **URL-Konvention: Plural für Listen UND Details.** `/feature/items` (Liste) + `/feature/items/[id]` (Detail). Niemals Singular für Detail.

## Sicherheit

- Settings-Button im TopBar ist defense-in-depth: er wird ausgeblendet, wenn Rolle ≠ admin. Der echte Schutz sitzt weiterhin server-seitig in [api/settings/route.ts:39-48](app/api/settings/route.ts#L39-L48) und in [features/settings/components/settings-dashboard.tsx](features/settings/components/settings-dashboard.tsx) (Access-Denied-Bildschirm).
- Rolle wird aus `session.user.role` gelesen (gesetzt in [auth.ts:87](auth.ts#L87)).

## Out of Scope

- Keine neue Settings-Page-Funktionalität, keine RBAC-Änderungen.
- Keine Refactorings an UserMenu / Avatar / Sign-out-Logik.
- Keine i18n-Erweiterung über die zwei nötigen neuen Strings („Zurück", „Einrichtung") hinaus.
- Kein Tile-Access-Refactoring auf der Workspace-Page.

## Risiken

- **Bookmarks auf alte Customer-URL**: gemildert durch 308-Redirect in `next.config.ts`.
- **Pages mit absichtlich engem Layout** (z.B. lange Read-Texte): wenn das nach Removal stört, fixen wir es per Page durch internen Container statt globaler Constraint.
- **Settings-Button vor Hydration**: Server-Component lädt `session`, übergibt `isAdmin` als Prop — kein Flash.
