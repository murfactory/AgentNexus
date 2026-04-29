// =============================================
// Swarm V3 — Cron helper
// =============================================
// Thin wrapper around `cron-parser` (v5+) so route-handlers stay agnostic of
// the lib's class API. Used by the schedules CRUD + the tick endpoint.
// =============================================

import { CronExpressionParser } from 'cron-parser';

/**
 * Computes the next firing time of a cron expression after `from` (UTC).
 * Throws if the expression is invalid — callers that handle user input should
 * pre-validate via `validateCron()`.
 */
export function computeNextRun(cron: string, from: Date = new Date()): Date {
    const interval = CronExpressionParser.parse(cron, {
        currentDate: from,
        tz: 'UTC',
    });
    return interval.next().toDate();
}

/**
 * Validates a cron expression. Returns a discriminated union so the caller can
 * narrow on `.ok` instead of exception-catching.
 */
export function validateCron(expr: string): { ok: true } | { ok: false; error: string } {
    try {
        CronExpressionParser.parse(expr);
        return { ok: true };
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Invalid cron expression';
        return { ok: false, error: message };
    }
}

// ── Preset constants used by the run-mode-selector ──────────────────
export const CRON_DAILY_8 = '0 8 * * *';
export const CRON_WEEKLY_MON_8 = '0 8 * * MON';
