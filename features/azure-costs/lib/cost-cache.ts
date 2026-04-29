import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import { fetchAllCostData } from "./azure-cost-api";
import { checkAndNotifyThresholds } from "./thresholds";
import type { CostOverview } from "./types";

export const SNAPSHOT_KEY = "overview-v1";
export const TTL_MS = 60 * 60 * 1000; // 1h

interface SnapshotRow {
    snapshot_key: string;
    subscription_id: string;
    currency: string | null;
    payload_json: string;
    fetched_at: Date;
    fetched_by: string | null;
}

async function readSnapshot(): Promise<SnapshotRow | null> {
    const pool = await getPool();
    const result = await pool
        .request()
        .input("key", sql.NVarChar(64), SNAPSHOT_KEY)
        .query<SnapshotRow>(
            "SELECT TOP 1 snapshot_key, subscription_id, currency, payload_json, fetched_at, fetched_by FROM AzureCostSnapshots WHERE snapshot_key = @key"
        );
    return result.recordset[0] ?? null;
}

async function writeSnapshot(
    subscriptionId: string,
    currency: string,
    overview: CostOverview,
    triggeredBy: string | null
): Promise<void> {
    const pool = await getPool();
    await pool
        .request()
        .input("key", sql.NVarChar(64), SNAPSHOT_KEY)
        .input("subscriptionId", sql.NVarChar(64), subscriptionId)
        .input("currency", sql.NVarChar(8), currency)
        .input("payload", sql.NVarChar(sql.MAX), JSON.stringify(overview))
        .input("by", sql.NVarChar(255), triggeredBy)
        .query(`
            MERGE AzureCostSnapshots AS target
            USING (SELECT @key AS k) AS source
            ON target.snapshot_key = source.k
            WHEN MATCHED THEN
                UPDATE SET subscription_id = @subscriptionId,
                           currency = @currency,
                           payload_json = @payload,
                           fetched_at = SYSUTCDATETIME(),
                           fetched_by = @by
            WHEN NOT MATCHED THEN
                INSERT (snapshot_key, subscription_id, currency, payload_json, fetched_by)
                VALUES (@key, @subscriptionId, @currency, @payload, @by);
        `);
}

function buildOverview(
    raw: Awaited<ReturnType<typeof fetchAllCostData>>,
    fetchedAt: Date,
    stale: boolean
): CostOverview {
    const deltaPct =
        raw.previousMonth.total > 0
            ? ((raw.mtdByService.total - raw.previousMonth.total) / raw.previousMonth.total) * 100
            : null;

    return {
        subscriptionId: raw.subscriptionId,
        fetchedAt: fetchedAt.toISOString(),
        stale,
        currency: raw.currency,
        mtd: {
            total: raw.mtdByService.total,
            byService: raw.mtdByService.rows,
            byResourceGroup: raw.mtdByResourceGroup.rows,
        },
        previousMonth: {
            total: raw.previousMonth.total,
            byService: raw.previousMonth.rows,
        },
        monthlyTrend: raw.monthlyTrend,
        deltaPct,
    };
}

/**
 * Returns the cost overview, refreshing from Azure if the cache is older than TTL_MS
 * or if `force` is true. On Azure-API failure with a non-empty cache, returns the
 * cache and marks `stale: true`.
 */
export async function getCostOverview(
    triggeredBy: string | null,
    force = false
): Promise<CostOverview> {
    const cached = await readSnapshot();
    const cacheAgeMs = cached ? Date.now() - new Date(cached.fetched_at).getTime() : Infinity;
    const cacheFresh = cached && cacheAgeMs < TTL_MS;

    if (cached && cacheFresh && !force) {
        const parsed: CostOverview = JSON.parse(cached.payload_json);
        return { ...parsed, stale: false };
    }

    try {
        const raw = await fetchAllCostData();
        const now = new Date();
        const overview = buildOverview(raw, now, false);
        await writeSnapshot(raw.subscriptionId, raw.currency, overview, triggeredBy);
        await checkAndNotifyThresholds(overview);
        return overview;
    } catch (err) {
        if (cached) {
            const parsed: CostOverview = JSON.parse(cached.payload_json);
            return { ...parsed, stale: true };
        }
        throw err;
    }
}
