# Swarm V3 M4-1 — Skill-Learning-Loop (Foundry-Vorschlag + Approval-Inbox)

**Goal:** Nach jedem Run analysiert ein Foundry-LLM die Signale (Reviewer-Notes, Worker-Outputs, User-Korrekturen) pro genutztem Skill und schlägt eine **neue Version** des `prompt_snippet` vor. Vorschläge landen mit `status='proposed'` in `SwarmAgentSkillVersions` und werden auf einer **Approval-Inbox-Page** `/swarm/skill-learnings` zur Akzeptanz/Ablehnung präsentiert. Akzeptierte Versionen werden zur neuen `active_version_id` auf dem Parent-Skill.

**Architecture:**
- DB-Schema fertig (Migration 032): `SwarmAgentSkillVersions(id, skill_id, version_number, prompt_snippet, additional_tool_ids, status='proposed'|'active'|'archived'|'rejected', source='manual'|'ai_proposal'|'user_correction', source_swarm_id, diff_explanation, signal_summary, confidence, approved_by, approved_at, created_at)`. Plus `SwarmAgentSkills.active_version_id` Pointer.
- Run-Ende-Hook fire-and-forget am Ende von `runSwarmV3` (nicht await — soll User-Wahrnehmung von Run-Completion nicht verzögern).
- Foundry-Call mit `gpt-5.4-mini` (cost-sensitive, JSON-strict). Per Skill ein einzelner LLM-Call mit allen Signalen aggregiert.
- **Guardrails (alle hart, im Code):**
  - Max 1 offener Vorschlag pro Skill (`status='proposed'`) gleichzeitig
  - Cooling-off 7 Tage nach Reject (kein neuer Vorschlag innerhalb des Fensters)
  - Confidence-Threshold 0.5 (sonst skip)
  - Schwellwert: mindestens 3 Signal-Quellen (Reviewer-Note, Worker-Output, User-Korrektur) bevor überhaupt ein Foundry-Call gemacht wird

---

## File Structure

**Created:**
- `features/swarm/lib/learning-capture.ts` — Hook + Foundry-Call + Insert-Logik
- `app/api/swarm/skill-learnings/route.ts` — GET (list für aktuellen User)
- `app/api/swarm/skill-learnings/[id]/route.ts` — GET (detail)
- `app/api/swarm/skill-learnings/[id]/accept/route.ts` — POST
- `app/api/swarm/skill-learnings/[id]/reject/route.ts` — POST
- `app/[locale]/swarm/skill-learnings/page.tsx` — Approval-Inbox-Page
- `features/swarm/components/skill-learning-card.tsx` — Card-Component (eine Version)
- `features/swarm/components/skill-learning-diff.tsx` — Side-by-side Diff (old vs new prompt_snippet)

**Modified:**
- `features/swarm/lib/engine-v3.ts` — am Ende von `runSwarmV3`, fire-and-forget call zu `captureLearnings(ctx)`
- `shared/lib/db/swarm-v3-client.ts` — Helpers: `listProposedSkillVersionsForUser(userId)`, `getSkillVersion(id)`, `acceptSkillVersion(id, userId)`, `rejectSkillVersion(id, userId)`, `hasOpenProposal(skillId)`, `getRecentRejectedAt(skillId)`, `insertProposedSkillVersion(...)`. Plus collect-helpers `getSkillSignals(swarmId, skillId)`.
- `features/swarm/lib/types-v3.ts` — `SkillVersion` interface
- `app/[locale]/swarm/page.tsx` — Navigation-Eintrag für `skill-learnings` (kleiner Button im workspace-list, oder über existierenden Settings-Pfad)

---

## Task 1: Type + DB-Helpers

- [ ] `types-v3.ts`: 
  ```typescript
  export interface SkillVersion {
      id: string;
      skill_id: string;
      version_number: number;
      prompt_snippet: string;
      additional_tool_ids: string[];
      status: SkillVersionStatus;  // 'proposed' | 'active' | 'archived' | 'rejected'
      source: SkillVersionSource;  // 'manual' | 'ai_proposal' | 'user_correction'
      source_swarm_id: string | null;
      diff_explanation: string | null;
      signal_summary: string | null;
      confidence: number | null;
      approved_by: string | null;
      approved_at: string | null;
      created_at: string;
  }
  ```
- [ ] `swarm-v3-client.ts` neue Helpers:
  - `mapSkillVersion(row)` — JSON-parse `additional_tool_ids`
  - `listProposedSkillVersionsForUser(userId)` — joint mit SwarmAgentSkills WHERE skill.user_id = @userId AND version.status = 'proposed'
  - `getSkillVersion(id)` — Detail mit Skill-Name + active-version's prompt_snippet (für Diff)
  - `hasOpenProposal(skillId): boolean` — `EXISTS (SELECT 1 FROM ... WHERE skill_id=@id AND status='proposed')`
  - `getRecentRejectedAt(skillId): Date | null` — letzter `rejected_at` falls < 7 Tage her
  - `insertProposedSkillVersion(opts)` — INSERT mit auto-version_number (max+1)
  - `acceptSkillVersion(id, userId)` — UPDATE status='active', approved_*=now/userId. Plus: ALTE active-Version → status='archived'. Plus: SwarmAgentSkills.active_version_id auf neue ID. Alles in einer Transaction.
  - `rejectSkillVersion(id, userId)` — UPDATE status='rejected', approved_by=userId, approved_at=now
- [ ] Commit: `feat(swarm-v3): SkillVersion type + DB-helpers (CRUD + accept/reject)`

## Task 2: Signal-Collection-Helper

Welche Signale sammeln pro Skill?

- [ ] `getSkillSignals(swarmId, skillId)` returns: 
  ```typescript
  {
      reviewerNotes: string[];     // Messages von role='reviewer'-Agents mit severity='warn'|'err'
      workerOutputs: string[];     // SwarmAgents.last_output von Agents die diese skill_id im Array hatten
      userCorrections: string[];   // SwarmMessages mit from_user_id IS NOT NULL UND content matched gegen Skill (Heuristik: erwähnt Skill-Name?)
      runSummary: string;          // workspace.result_summary
  }
  ```
  Heuristik User-Corrections: einfach alle Operator-Messages des Runs mit `from_user_id IS NOT NULL` reinpacken — der Foundry-Call entscheidet selbst was relevant für die Skill ist.
- [ ] Commit: `feat(swarm-v3): getSkillSignals helper für learning-capture`

## Task 3: learning-capture.ts (Foundry-Call + Guards)

- [ ] `features/swarm/lib/learning-capture.ts`:
  ```typescript
  import { generateCompletion } from '@/shared/lib/ai/ai-service';
  import { getModelFor } from '@/shared/config/defaults';
  import { 
      getSkillSignals, 
      hasOpenProposal, 
      getRecentRejectedAt, 
      insertProposedSkillVersion,
      getActiveSkillVersion,
  } from '@/shared/lib/db/swarm-v3-client';
  import type { SwarmExecutionContext } from './types-v3';

  const COOLDOWN_DAYS = 7;
  const MIN_SIGNALS = 3;
  const MIN_CONFIDENCE = 0.5;

  /** Fire-and-forget am Run-Ende. Niemals throwen. */
  export async function captureLearnings(ctx: SwarmExecutionContext): Promise<void> {
      try {
          // Welche Skills wurden im Run von Agenten genutzt?
          const skillIds = new Set<string>();
          for (const agent of ctx.agents) {
              for (const sid of agent.skill_ids) skillIds.add(sid);
          }
          for (const skillId of skillIds) {
              await captureForSkill(ctx, skillId).catch(err => {
                  console.warn(`[learning-capture] skill ${skillId}:`, err);
              });
          }
      } catch (err) {
          console.warn('[learning-capture] hook failed:', err);
      }
  }

  async function captureForSkill(ctx: SwarmExecutionContext, skillId: string) {
      // Guards
      if (await hasOpenProposal(skillId)) return;
      const lastReject = await getRecentRejectedAt(skillId);
      if (lastReject) {
          const ageMs = Date.now() - lastReject.getTime();
          if (ageMs < COOLDOWN_DAYS * 24 * 60 * 60 * 1000) return;
      }

      // Signals
      const signals = await getSkillSignals(ctx.swarmId, skillId);
      const signalCount = signals.reviewerNotes.length + signals.workerOutputs.length + signals.userCorrections.length;
      if (signalCount < MIN_SIGNALS) return;

      const activeVersion = await getActiveSkillVersion(skillId);
      if (!activeVersion) return;

      // Foundry-Call
      const systemPrompt = `Du bist ein Skill-Learning-Analyzer. Analysiere die Signale eines Swarm-Runs und entscheide ob das Prompt-Snippet einer Skill verbessert werden sollte. Antworte AUSSCHLIESSLICH mit gültigem JSON.`;
      const userPrompt = [
          `Aktuelles Skill-Snippet (Version ${activeVersion.version_number}):`,
          '```',
          activeVersion.prompt_snippet,
          '```',
          '',
          'Signale aus dem letzten Run:',
          '',
          'Reviewer-Notes:',
          ...signals.reviewerNotes.slice(0, 10).map(s => `- ${s.slice(0, 500)}`),
          '',
          'Worker-Outputs (Auszug):',
          ...signals.workerOutputs.slice(0, 5).map(s => `- ${s.slice(0, 800)}`),
          '',
          'User-Korrekturen:',
          ...signals.userCorrections.slice(0, 10).map(s => `- ${s.slice(0, 500)}`),
          '',
          'Run-Summary:',
          (signals.runSummary || '').slice(0, 1500),
          '',
          'Antworte mit:',
          '{',
          '  "should_propose": boolean,',
          '  "confidence": number (0..1),',
          '  "new_snippet": string|null,  // null wenn should_propose=false',
          '  "diff_explanation": string,  // Was hat sich geändert und warum',
          '  "signal_summary": string     // Welche Signale haben den Vorschlag getrieben',
          '}'
      ].join('\n');

      const result = await generateCompletion(
          getModelFor('intent'),  // gpt-5.4-mini (cheap, fast)
          [{ role: 'user', content: userPrompt }],
          systemPrompt,
          'json_object',
          0.2
      );

      let parsed: { should_propose: boolean; confidence: number; new_snippet: string | null; diff_explanation: string; signal_summary: string };
      try { parsed = JSON.parse(result.text); }
      catch { return; }
      if (!parsed.should_propose) return;
      if (parsed.confidence < MIN_CONFIDENCE) return;
      if (!parsed.new_snippet || parsed.new_snippet.trim() === activeVersion.prompt_snippet.trim()) return;

      await insertProposedSkillVersion({
          skillId,
          promptSnippet: parsed.new_snippet,
          additionalToolIds: activeVersion.additional_tool_ids,
          source: 'ai_proposal',
          sourceSwarmId: ctx.swarmId,
          diffExplanation: parsed.diff_explanation,
          signalSummary: parsed.signal_summary,
          confidence: parsed.confidence,
      });
  }
  ```
- [ ] Commit: `feat(swarm-v3): learning-capture mit Foundry-Vorschlag + Guards`

## Task 4: Engine-Hook

- [ ] In `engine-v3.ts` am Ende von `runSwarmV3`, NACH dem result-summary write, NACH `notifySwarmDone`, NICHT awaiten:
  ```typescript
  // M4: Skill-Learning-Hook (fire-and-forget). Soll User nicht warten lassen.
  captureLearnings(ctx).catch(err => {
      console.warn('[learning-capture] background hook failed:', err);
  });
  ```
- [ ] Import oben hinzufügen.
- [ ] Commit: `feat(swarm-v3): engine fired captureLearnings am Run-Ende`

## Task 5: API Routes

- [ ] `app/api/swarm/skill-learnings/route.ts` — GET, swarm-tile-access
  - Returns `{ versions: SkillVersion[] }` plus `skill_name`, `current_active_snippet` (joined)
- [ ] `app/api/swarm/skill-learnings/[id]/route.ts` — GET (detail with old + new snippet for diff)
- [ ] `app/api/swarm/skill-learnings/[id]/accept/route.ts` — POST. Ownership-check: skill.user_id === session.user.email. Calls `acceptSkillVersion`.
- [ ] `app/api/swarm/skill-learnings/[id]/reject/route.ts` — POST. Ownership-check + `rejectSkillVersion`.
- [ ] Commit: `feat(swarm-v3): /api/swarm/skill-learnings CRUD + accept/reject`

## Task 6: Approval-Inbox Page

- [ ] `app/[locale]/swarm/skill-learnings/page.tsx` — Client component, swarm-tile-access
- [ ] Mirror der `team-library`-Style: Card-Grid mit Skill-Name + Version-Number + Confidence-Badge (mit Color-Coding nach value 0-1) + Signal-Summary
- [ ] Click auf Card: öffnet Detail-Drawer mit Side-by-side Diff-View
- [ ] 3 Aktion-Buttons: "Akzeptieren" (grün), "Bearbeiten & Akzeptieren" (gelb, öffnet Textarea zum Editieren des new_snippet vor Accept), "Verwerfen" (rot)
- [ ] Empty-State: "Keine offenen Vorschläge. Skills lernen aus Run-Feedback — sobald genug Signale vorhanden sind, erscheinen hier Vorschläge."
- [ ] Header: PageTitle via Hook
- [ ] Navigation-Link: in `app/[locale]/swarm/page.tsx` ein neuer Button "Skill-Learnings" (analog "Rollen", "Skills") in der Workspace-Liste-Header.
- [ ] Commit: `feat(swarm-v3): /swarm/skill-learnings Approval-Inbox-Page`

## Task 7: Build verify + Commit-Plan-File

- [ ] `npm run build` (TypeScript phase green)
- [ ] Plan-File committen: `docs(swarm-v3): M4-1 plan`
- [ ] Final report
