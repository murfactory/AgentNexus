import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import { insertNotification } from "@/shared/lib/db/notifications-client";
import type { CostOverview } from "./types";
import { formatMoney } from "./format";

export interface CostThresholds {
    eurLimit: number | null;
    eurEnabled: boolean;
    deltaPct: number | null;
    deltaEnabled: boolean;
    updatedBy: string | null;
    updatedAt: string;
}

interface ThresholdRow {
    id: number;
    eur_limit: number | null;
    eur_enabled: boolean;
    delta_pct: number | null;
    delta_enabled: boolean;
    updated_by: string | null;
    updated_at: Date;
}

function rowToThresholds(row: ThresholdRow): CostThresholds {
    return {
        eurLimit: row.eur_limit !== null ? Number(row.eur_limit) : null,
        eurEnabled: !!row.eur_enabled,
        deltaPct: row.delta_pct !== null ? Number(row.delta_pct) : null,
        deltaEnabled: !!row.delta_enabled,
        updatedBy: row.updated_by,
        updatedAt: row.updated_at.toISOString(),
    };
}

export async function getThresholds(): Promise<CostThresholds> {
    const pool = await getPool();
    const result = await pool.request().query<ThresholdRow>(
        "SELECT TOP 1 id, eur_limit, eur_enabled, delta_pct, delta_enabled, updated_by, updated_at FROM AzureCostThresholds WHERE id = 1"
    );
    if (result.recordset.length === 0) {
        // Self-heal: row was deleted, recreate with defaults
        await pool.request().query(
            "INSERT INTO AzureCostThresholds (id, eur_limit, eur_enabled, delta_pct, delta_enabled) VALUES (1, NULL, 0, NULL, 0)"
        );
        return {
            eurLimit: null,
            eurEnabled: false,
            deltaPct: null,
            deltaEnabled: false,
            updatedBy: null,
            updatedAt: new Date().toISOString(),
        };
    }
    return rowToThresholds(result.recordset[0]);
}

export async function updateThresholds(
    input: Pick<CostThresholds, "eurLimit" | "eurEnabled" | "deltaPct" | "deltaEnabled">,
    updatedBy: string
): Promise<CostThresholds> {
    const pool = await getPool();
    await pool
        .request()
        .input("eur_limit", sql.Decimal(10, 2), input.eurLimit)
        .input("eur_enabled", sql.Bit, input.eurEnabled ? 1 : 0)
        .input("delta_pct", sql.Decimal(5, 2), input.deltaPct)
        .input("delta_enabled", sql.Bit, input.deltaEnabled ? 1 : 0)
        .input("updated_by", sql.NVarChar(255), updatedBy)
        .query(`
            UPDATE AzureCostThresholds
               SET eur_limit = @eur_limit,
                   eur_enabled = @eur_enabled,
                   delta_pct = @delta_pct,
                   delta_enabled = @delta_enabled,
                   updated_by = @updated_by,
                   updated_at = SYSUTCDATETIME()
             WHERE id = 1
        `);
    return getThresholds();
}

async function listActiveAdminIds(): Promise<number[]> {
    const pool = await getPool();
    const result = await pool.request().query<{ id: number }>(
        "SELECT id FROM WorkspaceUsers WHERE role = 'admin' AND is_active = 1"
    );
    return result.recordset.map((r) => r.id);
}

/** Check if an alert with this source_id already exists for ANY user (dedup signal). */
async function alertAlreadyFired(sourceId: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool
        .request()
        .input("source", sql.NVarChar(50), "azure-costs")
        .input("source_id", sql.NVarChar(100), sourceId)
        .query<{ cnt: number }>(
            "SELECT COUNT(*) AS cnt FROM Notifications WHERE source = @source AND source_id = @source_id"
        );
    return (result.recordset[0]?.cnt ?? 0) > 0;
}

/**
 * Compares the latest cost overview against configured thresholds and fires
 * one notification per breached threshold per month per admin (deduped via source_id).
 * No-op if thresholds disabled or already fired this month.
 *
 * Errors are caught and logged — threshold-check failure must NOT break the cost API.
 */
export async function checkAndNotifyThresholds(overview: CostOverview): Promise<void> {
    try {
        const thresholds = await getThresholds();
        if (!thresholds.eurEnabled && !thresholds.deltaEnabled) return;

        const month = overview.fetchedAt.slice(0, 7); // 'YYYY-MM'
        const currency = overview.currency;

        const breaches: Array<{ sourceId: string; title: string; body: string }> = [];

        if (
            thresholds.eurEnabled &&
            thresholds.eurLimit !== null &&
            overview.mtd.total >= thresholds.eurLimit
        ) {
            breaches.push({
                sourceId: `eur:${month}`,
                title: `Azure-Kosten-Limit erreicht (${formatMoney(thresholds.eurLimit, currency)})`,
                body: `Aktueller Monat: ${formatMoney(overview.mtd.total, currency)}. Limit von ${formatMoney(thresholds.eurLimit, currency)} überschritten.`,
            });
        }

        if (
            thresholds.deltaEnabled &&
            thresholds.deltaPct !== null &&
            overview.deltaPct !== null &&
            overview.deltaPct >= thresholds.deltaPct
        ) {
            breaches.push({
                sourceId: `delta:${month}`,
                title: `Azure-Kostenanstieg ${overview.deltaPct.toFixed(1)} % über Vormonat`,
                body: `Schwelle: +${thresholds.deltaPct.toFixed(1)} %. Aktueller Monat: ${formatMoney(overview.mtd.total, currency)}, Vormonat: ${formatMoney(overview.previousMonth.total, currency)}.`,
            });
        }

        if (breaches.length === 0) return;

        const adminIds = await listActiveAdminIds();
        if (adminIds.length === 0) return;

        for (const breach of breaches) {
            if (await alertAlreadyFired(breach.sourceId)) continue;
            for (const userId of adminIds) {
                await insertNotification({
                    userId,
                    source: "azure-costs",
                    sourceId: breach.sourceId,
                    title: breach.title,
                    body: breach.body,
                    linkUrl: "/azure-costs",
                });
            }
        }
    } catch (err: any) {
        console.error("[azure-costs] threshold-check failed:", err?.message || err);
    }
}
