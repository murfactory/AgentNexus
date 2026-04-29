import { DefaultAzureCredential } from "@azure/identity";
import type { CostRow, MonthlyCostRow } from "./types";

const COST_MGMT_SCOPE = "https://management.azure.com/.default";
const API_VERSION = "2023-11-01";

let credentialSingleton: DefaultAzureCredential | null = null;
function getCredential(): DefaultAzureCredential {
    if (!credentialSingleton) {
        credentialSingleton = new DefaultAzureCredential();
    }
    return credentialSingleton;
}

export function getSubscriptionId(): string {
    const id = process.env.AZURE_SUBSCRIPTION_ID;
    if (!id) {
        throw new Error(
            "AZURE_SUBSCRIPTION_ID is not set. Add it to .env.local (or App Service config)."
        );
    }
    return id;
}

interface CostMgmtResponse {
    properties: {
        columns: Array<{ name: string; type: string }>;
        rows: Array<Array<string | number>>;
    };
}

async function queryCostManagement(
    subscriptionId: string,
    body: Record<string, unknown>
): Promise<CostMgmtResponse> {
    const token = await getCredential().getToken(COST_MGMT_SCOPE);
    if (!token) throw new Error("Failed to acquire Azure access token");

    const url = `https://management.azure.com/subscriptions/${subscriptionId}/providers/Microsoft.CostManagement/query?api-version=${API_VERSION}`;
    const res = await fetch(url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });

    if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Cost Management API ${res.status}: ${text.slice(0, 500)}`);
    }
    return (await res.json()) as CostMgmtResponse;
}

function parseGroupedRows(resp: CostMgmtResponse): { rows: CostRow[]; currency: string } {
    const cols = resp.properties.columns.map((c) => c.name);
    const costIdx = cols.indexOf("Cost");
    const currencyIdx = cols.indexOf("Currency");
    const groupIdx = cols.findIndex((c) => c !== "Cost" && c !== "Currency");

    const rows: CostRow[] = resp.properties.rows.map((r) => ({
        name: (r[groupIdx] as string) || "(none)",
        cost: Number(r[costIdx]) || 0,
    }));
    const currency = (resp.properties.rows[0]?.[currencyIdx] as string) || "EUR";
    return { rows: rows.sort((a, b) => b.cost - a.cost), currency };
}

export interface MtdByDimensionResult {
    rows: CostRow[];
    currency: string;
    total: number;
}

async function fetchMtdByDimension(
    subscriptionId: string,
    dimension: "ServiceName" | "ResourceGroupName"
): Promise<MtdByDimensionResult> {
    const resp = await queryCostManagement(subscriptionId, {
        type: "ActualCost",
        timeframe: "MonthToDate",
        dataset: {
            granularity: "None",
            aggregation: { totalCost: { name: "Cost", function: "Sum" } },
            grouping: [{ type: "Dimension", name: dimension }],
        },
    });
    const { rows, currency } = parseGroupedRows(resp);
    const total = rows.reduce((sum, r) => sum + r.cost, 0);
    return { rows, currency, total };
}

async function fetchMtdByResourceGroupWithServices(
    subscriptionId: string
): Promise<MtdByDimensionResult> {
    const resp = await queryCostManagement(subscriptionId, {
        type: "ActualCost",
        timeframe: "MonthToDate",
        dataset: {
            granularity: "None",
            aggregation: { totalCost: { name: "Cost", function: "Sum" } },
            grouping: [
                { type: "Dimension", name: "ResourceGroupName" },
                { type: "Dimension", name: "ServiceName" },
            ],
        },
    });

    const cols = resp.properties.columns.map((c) => c.name);
    const costIdx = cols.indexOf("Cost");
    const currencyIdx = cols.indexOf("Currency");
    const rgIdx = cols.indexOf("ResourceGroupName");
    const serviceIdx = cols.indexOf("ServiceName");

    const currency = (resp.properties.rows[0]?.[currencyIdx] as string) || "EUR";

    const rgMap = new Map<string, CostRow>();

    for (const r of resp.properties.rows) {
        const rgName = (r[rgIdx] as string) || "(none)";
        const serviceName = (r[serviceIdx] as string) || "Unknown";
        const cost = Number(r[costIdx]) || 0;

        if (!rgMap.has(rgName)) {
            rgMap.set(rgName, { name: rgName, cost: 0, services: [] });
        }
        
        const rg = rgMap.get(rgName)!;
        rg.cost += cost;
        rg.services!.push({ name: serviceName, cost });
    }

    const rows = Array.from(rgMap.values()).sort((a, b) => b.cost - a.cost);
    for (const row of rows) {
        row.services!.sort((a, b) => b.cost - a.cost);
    }
    
    const total = rows.reduce((sum, r) => sum + r.cost, 0);

    return { rows, currency, total };
}

async function fetchPreviousMonthByService(
    subscriptionId: string
): Promise<{ rows: CostRow[]; currency: string; total: number }> {
    const now = new Date();
    const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevMonthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    const resp = await queryCostManagement(subscriptionId, {
        type: "ActualCost",
        timeframe: "Custom",
        timePeriod: { from: fmt(prevMonthStart), to: fmt(prevMonthEnd) },
        dataset: {
            granularity: "None",
            aggregation: { totalCost: { name: "Cost", function: "Sum" } },
            grouping: [{ type: "Dimension", name: "ServiceName" }],
        },
    });
    const { rows, currency } = parseGroupedRows(resp);
    const total = rows.reduce((sum, r) => sum + r.cost, 0);
    return { rows, currency, total };
}

async function fetchMonthlyTrend(
    subscriptionId: string
): Promise<{ rows: MonthlyCostRow[]; currency: string }> {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    const resp = await queryCostManagement(subscriptionId, {
        type: "ActualCost",
        timeframe: "Custom",
        timePeriod: { from: fmt(start), to: fmt(now) },
        dataset: {
            granularity: "Monthly",
            aggregation: { totalCost: { name: "Cost", function: "Sum" } },
        },
    });
    const cols = resp.properties.columns.map((c) => c.name);
    const costIdx = cols.indexOf("Cost");
    const monthIdx = cols.indexOf("BillingMonth");
    const currencyIdx = cols.indexOf("Currency");

    const rows: MonthlyCostRow[] = resp.properties.rows
        .map((r) => ({
            month: String(r[monthIdx]).slice(0, 10),
            cost: Number(r[costIdx]) || 0,
        }))
        .sort((a, b) => a.month.localeCompare(b.month));
    const currency = (resp.properties.rows[0]?.[currencyIdx] as string) || "EUR";
    return { rows, currency };
}

export interface RawCostFetchResult {
    subscriptionId: string;
    currency: string;
    mtdByService: MtdByDimensionResult;
    mtdByResourceGroup: MtdByDimensionResult;
    previousMonth: { rows: CostRow[]; total: number };
    monthlyTrend: MonthlyCostRow[];
}

export async function fetchAllCostData(): Promise<RawCostFetchResult> {
    const subscriptionId = getSubscriptionId();
    const [byService, byRg, prevMonth, monthly] = await Promise.all([
        fetchMtdByDimension(subscriptionId, "ServiceName"),
        fetchMtdByResourceGroupWithServices(subscriptionId),
        fetchPreviousMonthByService(subscriptionId),
        fetchMonthlyTrend(subscriptionId),
    ]);

    return {
        subscriptionId,
        currency: byService.currency || "EUR",
        mtdByService: byService,
        mtdByResourceGroup: byRg,
        previousMonth: { rows: prevMonth.rows, total: prevMonth.total },
        monthlyTrend: monthly.rows,
    };
}
