// =============================================
// Swarm V3 M4-1 — Skill-Learning-Capture
// =============================================
// Fire-and-forget hook called from `runSwarmV3` after a run completes.
// Per skill that any agent in the run actually used, ask Foundry whether
// the prompt-snippet should be improved based on the run's signals
// (reviewer-notes, worker-outputs, user-corrections, run-summary). If
// yes, insert a `proposed` SkillVersion into SwarmAgentSkillVersions —
// the user reviews it on /swarm/skill-learnings and accepts/rejects.
//
// Hard guardrails (all enforced here, not on the SQL side):
//   - Max 1 open proposal per skill at a time
//   - 7-day cool-off after a reject (no new proposals during the window)
//   - Foundry confidence threshold 0.5
//   - Min 3 signal sources combined (reviewer + worker + user) before a
//     Foundry-Call is even attempted
//
// MUST NEVER throw to the caller — the engine's run-completion path is
// not allowed to fail because a learning-capture had a Foundry timeout.
// =============================================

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

interface LearningProposal {
    should_propose: boolean;
    confidence: number;
    new_snippet: string | null;
    diff_explanation: string;
    signal_summary: string;
}

/**
 * Fire-and-forget hook. Iterates over every skill that an agent in the
 * run had assigned and tries to capture a learning per skill. Errors are
 * swallowed — the engine's success path must not depend on this.
 */
export async function captureLearnings(ctx: SwarmExecutionContext): Promise<void> {
    try {
        // Collect distinct skill_ids assigned to any agent in the run.
        const skillIds = new Set<string>();
        for (const agent of ctx.agents) {
            for (const sid of agent.skill_ids ?? []) {
                if (sid) skillIds.add(String(sid).toLowerCase());
            }
        }
        if (skillIds.size === 0) return;

        for (const skillId of skillIds) {
            // Per-skill failures must not abort the loop — one Foundry
            // timeout shouldn't kill learning for the next skill.
            await captureForSkill(ctx, skillId).catch(err => {
                console.warn(`[learning-capture] skill ${skillId}:`, err?.message ?? err);
            });
        }
    } catch (err: any) {
        console.warn('[learning-capture] hook failed:', err?.message ?? err);
    }
}

async function captureForSkill(ctx: SwarmExecutionContext, skillId: string): Promise<void> {
    // Guard 1 — only one open proposal per skill at a time
    if (await hasOpenProposal(skillId)) return;

    // Guard 2 — 7-day cool-off after a reject
    const lastReject = await getRecentRejectedAt(skillId);
    if (lastReject) {
        const ageMs = Date.now() - lastReject.getTime();
        if (ageMs < COOLDOWN_DAYS * 24 * 60 * 60 * 1000) return;
    }

    // Guard 3 — min signal sources
    const signals = await getSkillSignals(ctx.swarmId, skillId);
    const signalCount =
        signals.reviewerNotes.length +
        signals.workerOutputs.length +
        signals.userCorrections.length;
    if (signalCount < MIN_SIGNALS) return;

    // Guard 4 — corrupted skill data: no active version on the parent
    const activeVersion = await getActiveSkillVersion(skillId);
    if (!activeVersion) return;

    // Build the Foundry prompt
    const systemPrompt =
        'Du bist ein Skill-Learning-Analyzer. Analysiere die Signale eines ' +
        'Swarm-Runs und entscheide ob das Prompt-Snippet einer Skill ' +
        'verbessert werden sollte. Sei konservativ: schlage nur dann eine ' +
        'neue Version vor wenn die Signale klar einen Mehrwert zeigen. ' +
        'Antworte AUSSCHLIESSLICH mit gültigem JSON.';

    const userPromptLines: string[] = [
        `Skill: "${activeVersion.skill_name ?? skillId}"`,
        `Aktuelle Version: ${activeVersion.version_number}`,
        '',
        'Aktuelles Prompt-Snippet:',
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
        'Antworte mit JSON:',
        '{',
        '  "should_propose": boolean,',
        '  "confidence": number (0..1),',
        '  "new_snippet": string|null,',
        '  "diff_explanation": string,',
        '  "signal_summary": string',
        '}',
    ];

    let raw: string;
    try {
        raw = await generateCompletion(
            getModelFor('intent'),
            [{ role: 'user', content: userPromptLines.join('\n') }],
            systemPrompt,
            'json_object',
            0.2,
        );
    } catch (err: any) {
        console.warn(`[learning-capture] Foundry-Call for ${skillId} failed:`, err?.message ?? err);
        return;
    }

    // Strip occasional markdown fences before parsing
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    let parsed: LearningProposal;
    try {
        parsed = JSON.parse(cleaned) as LearningProposal;
    } catch {
        console.warn(`[learning-capture] failed to parse Foundry response for ${skillId}`);
        return;
    }

    if (!parsed.should_propose) return;
    if (typeof parsed.confidence !== 'number' || parsed.confidence < MIN_CONFIDENCE) return;
    if (!parsed.new_snippet || typeof parsed.new_snippet !== 'string') return;
    if (parsed.new_snippet.trim() === activeVersion.prompt_snippet.trim()) return;

    await insertProposedSkillVersion({
        skillId,
        promptSnippet: parsed.new_snippet,
        additionalToolIds: activeVersion.additional_tool_ids ?? [],
        source: 'ai_proposal',
        sourceSwarmId: ctx.swarmId,
        diffExplanation: parsed.diff_explanation ?? null,
        signalSummary: parsed.signal_summary ?? null,
        confidence: parsed.confidence,
    });
}
