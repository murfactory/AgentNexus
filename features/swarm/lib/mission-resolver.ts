// =============================================
// Swarm V3 — Mission Templating Resolver
// =============================================
// Substitutes `{{key}}` / `{{key.path}}` / `{{key | default:'fallback'}}` /
// date-tokens (`{{now}}`, `{{now-7d}}`, `{{now+30d}}`) inside a template
// string against an `input_values` payload from the team-library form.
//
// Used in two places:
//   - drawer preview line above the submit button (live `useMemo`)
//   - backend POST /api/swarm/v2/route on workspace creation
//
// Design notes:
//   - Path lookup walks dot-separated keys (e.g. `customer.name` → values.customer.name).
//   - When a path resolves to undefined / null / empty-string, the default
//     filter (if any) is consulted; otherwise the placeholder collapses to ''.
//   - Date tokens emit ISO-date (YYYY-MM-DD) in UTC.
//   - Function is pure + deterministic given the `now` arg → trivially testable.
// =============================================

/**
 * Resolve a mission-template against an input-values payload.
 *
 * @param template Raw template string with `{{...}}` placeholders.
 * @param values   Field-keyed payload (string or PickerValue object per field).
 * @param now      Reference date for `{{now}}` / `{{now±Nd}}`. Defaults to `new Date()`.
 * @param extras   Optional extra context (M3a). Path lookups try `extras` first
 *                 and fall back to `values` so e.g. `{{last_run_at}}` resolves
 *                 from `extras.last_run_at` even when the user-form payload
 *                 does not carry that key.
 * @returns        Substituted string. Unresolved placeholders collapse to empty.
 */
export function resolveMissionTemplate(
    template: string,
    values: Record<string, unknown>,
    now: Date = new Date(),
    extras?: Record<string, unknown>,
): string {
    return template.replace(/\{\{([^}]+)\}\}/g, (_, expr: string) => {
        const [pathPartRaw, ...filterParts] = expr.split('|').map((s) => s.trim());
        const pathPart = pathPartRaw ?? '';
        const filter = filterParts.join('|');

        // ── Date tokens ───────────────────────────────────────
        if (pathPart === 'now') return now.toISOString().slice(0, 10);
        const dateMatch = pathPart.match(/^now([+-])(\d+)d$/);
        if (dateMatch) {
            const sign = dateMatch[1] === '-' ? -1 : 1;
            const days = parseInt(dateMatch[2], 10);
            const d = new Date(now);
            d.setDate(d.getDate() + sign * days);
            return d.toISOString().slice(0, 10);
        }

        // ── Path lookup: "customer.name" → values.customer.name ──
        // M3a: extras (e.g. `last_run_at`) is consulted FIRST so cron-driven
        // schedule context can override user-form values for shared keys.
        const parts = pathPart.split('.');
        const sources: Array<Record<string, unknown> | undefined> = [extras, values];
        let v: unknown = undefined;
        for (const source of sources) {
            if (!source) continue;
            let cur: unknown = source;
            let ok = true;
            for (const p of parts) {
                if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
                    cur = (cur as Record<string, unknown>)[p];
                } else {
                    ok = false;
                    break;
                }
            }
            if (ok && cur !== undefined && cur !== null && cur !== '') {
                v = cur;
                break;
            }
        }

        if (v !== undefined && v !== null && v !== '') return String(v);

        // ── default filter: `default:foo` / `default:'foo'` / `default: "foo"` ──
        const defMatch = filter.match(/^default\s*:\s*['"]?([^'"]*)['"]?\s*$/);
        if (defMatch) return defMatch[1];

        return '';
    });
}
