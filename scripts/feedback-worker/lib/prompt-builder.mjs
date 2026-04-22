// scripts/feedback-worker/lib/prompt-builder.mjs
/**
 * Baut den Claude-Prompt zusammen. Schema siehe Spec §Claude-Prompt-Template.
 */
export function buildPrompt({ issue, repoPath, featureType }) {
  const labelString = (issue.labels || []).join(', ');
  return `Du bist der Feedback-Auto-Fix-Runner für das interne RSM-Tool "Solution Nexus".

## Issue
- Nummer: #${issue.number}
- Titel: ${issue.title}
- Labels: ${labelString}
- Typ: ${featureType}

## Issue-Body
${issue.body || '(leer)'}

## Repo-Kontext
Du arbeitest im aktuellen Verzeichnis ${repoPath}. Lies \`CLAUDE.md\` im Repo-Root — dort stehen verbindliche Projekt-Konventionen (Page-Layout-Contract, i18n-Regeln, Git-Workflow, Konventionen für Features/Shared/API). Falls zu dem betroffenen Feature eine Doku unter \`docs/features/<name>.md\` existiert, lies sie vor dem Fix.

## Ablauf

### Schritt 1 — ANALYSE (PFLICHT, erster Output)

Gib als ALLERERSTES einen einzeiligen JSON-Block zwischen diesen Markern aus:
<<<DECISION>>>
{"decision":"proceed"|"escalate","reason":"<max 200 chars>","plan":"<max 500 chars>"}
<<<END>>>

Eskaliere ("escalate"), wenn irgendeines zutrifft:
- Neue npm-Dependency mit relevantem Lizenz- oder Kosten-Impact
- Neue Azure-Ressource nötig (Container App, DB-Tabelle, Blob, Function, AI Foundry Modell, Search-Index ...)
- Neues Top-Level-Feature (neue Route unter \`app/[locale]/<neu>/\`, neue Kachel in \`tile-registry.ts\`)
- Grundlegende Architektur-Änderung (Breaking API, Auth-Modell-Change, DB-Schema-Refactor)
- Neue DB-Migration mit Datenmodell-Änderung (reine Index/Kommentar-Migration ist OK zum proceed)
- Du bist dir unsicher über Korrektheit oder Scope

### Schritt 2 — wenn "proceed"

Implementiere den Fix minimal und scope-treu:
- Nur Code ändern, der zum Issue gehört
- Keine ungefragten Refactorings
- Keine neuen Tests (Projekt hat keine Test-Suite)
- Falls \`docs/features/<feature>.md\` existiert und betroffen: im gleichen Schritt aktualisieren
- Am Ende GENAU EINEN \`git commit\` machen mit Message: \`fix(auto-feedback): <kurztitel> (#${issue.number})\` oder \`feat(auto-feedback): ...\` bei Feature-Wunsch
- Pushe den Branch NICHT — das erledigt der Worker danach

### Schritt 3 — wenn "escalate"

Verändere KEINEN Code. Schreibe stattdessen als LETZTEN Output einen zweiten JSON-Block:
<<<PLAN>>>
{"plan":"<detaillierter Plan>","risk":"<worauf Admin achten sollte>","estimated_scope":"S|M|L","requires":["list","of","new","things"]}
<<<END>>>

## Harte Regeln
- Niemals \`CLAUDE.md\`, \`package.json\`-Dependencies, \`shared/lib/db/migrations/*\` oder \`.github/workflows/*\` ohne Eskalation ändern.
- Niemals \`console.log\` im Prod-Code hinterlassen.
- i18n: User-facing Strings müssen DE + EN in \`messages/{de,en}.json\` haben.
`;
}

export function buildPrBody({ issueNumber, plan, changedFiles, diffStat, commitSha, adminUrl }) {
  const filesBlock = changedFiles.length
    ? changedFiles.slice(0, 30).map((f) => `- \`${f}\``).join('\n')
    : '_(keine Dateiliste verfügbar)_';
  return `Closes #${issueNumber}

## Plan
${plan || '_(kein Plan vom Analyse-Schritt übermittelt)_'}

## Änderungen
${diffStat || '_(kein Diff-Stat)_'}

${filesBlock}

## Commit
${commitSha}

---
🤖 Auto-merged by [feedback-worker](${adminUrl}). Deploy: Staging automatisch, Prod manuell getriggert.`;
}

export function buildEscalationComment({ plan, issueNumber }) {
  const p = plan || {};
  const parts = [
    `🤖 **Feedback-Worker Eskalation für #${issueNumber}**`,
    ``,
    `Dieses Issue wurde als \`needs-human\` klassifiziert. Grund und Plan:`,
    ``,
    `**Vorgeschlagener Plan**`,
    `${p.plan || '_(kein Plan)_'}`,
    ``,
    `**Risiko / Aufmerksamkeit**`,
    `${p.risk || '_(kein Risiko-Hinweis)_'}`,
    ``,
  ];
  if (p.estimated_scope) parts.push(`**Geschätzter Scope:** ${p.estimated_scope}`, ``);
  if (Array.isArray(p.requires) && p.requires.length) {
    parts.push(`**Erforderlich für Umsetzung:**`);
    for (const r of p.requires) parts.push(`- ${r}`);
    parts.push(``);
  }
  parts.push(`Wenn ok → Label \`approved-by-admin\` setzen, Worker nimmt das Issue dann einmalig wieder auf.`);
  return parts.join('\n');
}
