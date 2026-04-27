import { auth } from "@/auth";
import { AzureDevOpsService, type ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { ADO_API_VERSION } from "@/shared/config/defaults";
import {
  ADO_DECISION_WIT_TYPE,
  ADO_RISK_WIT_TYPE,
  ADO_FIELDS,
  type RiskLevel,
} from "./wit-config";
import type {
  DevOpsDecisionItem,
  DevOpsRiskItem,
  DevOpsItemBase,
} from "../../types";

/**
 * Get an authenticated AzureDevOpsService scoped to the *projektplaner* tile.
 * The existing getAuthenticatedDevOpsService() helper is gated on the devops
 * tile, which projektplaner users may not have. We intentionally don't reuse
 * it here.
 */
export async function getDevOpsServiceForProjektplaner(): Promise<
  { service: AzureDevOpsService } | { error: { message: string; status: number } }
> {
  const session = await auth();
  if (!session?.accessToken) {
    return { error: { message: "no_devops_token", status: 401 } };
  }
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    return { error: { message: "AZURE_DEVOPS_ORG not configured", status: 500 } };
  }
  return { service: new AzureDevOpsService(session.accessToken, org) };
}

const STATE_CATEGORY: Record<string, DevOpsItemBase["state_category"]> = {
  // Decision states
  Proposed: "Proposed",
  Approved: "Resolved",
  Rejected: "Removed",
  Superseded: "Removed",
  // Risk states
  Open: "Proposed",
  Mitigating: "InProgress",
  Accepted: "Resolved",
  Transferred: "Resolved",
  Closed: "Completed",
  // Common
  Removed: "Removed",
};

function categorize(state: string): DevOpsItemBase["state_category"] {
  return STATE_CATEGORY[state] ?? "Unknown";
}

function parseRiskLevel(v: unknown): RiskLevel | null {
  if (v === "Low" || v === "Medium" || v === "High") return v;
  return null;
}

function parseTags(v: unknown): string[] {
  if (typeof v !== "string" || v.trim().length === 0) return [];
  return v.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
}

function adoUrl(org: string, projectName: string, id: number): string {
  return `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(projectName)}/_workitems/edit/${id}`;
}

function toBase(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsItemBase {
  const f = item.fields as Record<string, unknown>;
  const assignedTo = f["System.AssignedTo"] as
    | { displayName?: string; uniqueName?: string }
    | string
    | undefined;
  const ownerDisplay = typeof assignedTo === "object"
    ? assignedTo?.displayName ?? null
    : null;
  const ownerEmail = typeof assignedTo === "object"
    ? assignedTo?.uniqueName ?? null
    : null;
  const state = String(f["System.State"] ?? "Unknown");

  return {
    ado_id: item.id,
    title: String(f["System.Title"] ?? "Untitled"),
    state,
    state_category: categorize(state),
    owner_display_name: ownerDisplay,
    owner_email: ownerEmail,
    description_html: (f["System.Description"] as string | undefined) ?? null,
    tags: parseTags(f["System.Tags"]),
    area_path: String(f["System.AreaPath"] ?? ""),
    iteration_path: (f["System.IterationPath"] as string | undefined) ?? null,
    ado_url: adoUrl(org, projectName, item.id),
    changed_date: String(f["System.ChangedDate"] ?? new Date().toISOString()),
  };
}

function decisionFromAdo(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsDecisionItem {
  const f = item.fields as Record<string, unknown>;
  return {
    ...toBase(item, org, projectName),
    decision_date: (f[ADO_FIELDS.decisionDate] as string | undefined) ?? null,
  };
}

function riskFromAdo(
  item: ADOWorkItem,
  org: string,
  projectName: string,
): DevOpsRiskItem {
  const f = item.fields as Record<string, unknown>;
  return {
    ...toBase(item, org, projectName),
    probability: parseRiskLevel(f[ADO_FIELDS.probability]),
    impact: parseRiskLevel(f[ADO_FIELDS.impact]),
    identified_date: (f[ADO_FIELDS.identifiedDate] as string | undefined) ?? null,
    mitigation_plan_html: (f[ADO_FIELDS.mitigationPlan] as string | undefined) ?? null,
  };
}

interface QueryOpts {
  service: AzureDevOpsService;
  org: string;
  projectName: string;
  areaPath?: string | null;
}

/**
 * Run a WIQL query and batch-fetch full item details. Returns raw ADOWorkItem[].
 * Throws if the WIT type does not exist (caller should map the error).
 */
async function queryWits(opts: QueryOpts, witType: string, orderField: string): Promise<ADOWorkItem[]> {
  const { service, projectName, areaPath } = opts;
  const escapedType = witType.replace(/'/g, "''");
  const escapedProject = projectName.replace(/'/g, "''");
  const areaClause = areaPath
    ? `AND [System.AreaPath] UNDER '${areaPath.replace(/'/g, "''")}'`
    : "";
  const wiql = {
    query: `SELECT [System.Id] FROM WorkItems
            WHERE [System.TeamProject] = '${escapedProject}'
              AND [System.WorkItemType] = '${escapedType}'
              ${areaClause}
              AND [System.State] <> 'Removed'
            ORDER BY [${orderField}] DESC`,
  };

  // service.fetch is private — go via getWorkItemsFromWeb-shaped flow:
  // Re-implement minimally because we need a custom WIQL.
  const result = await (service as unknown as {
    fetch: (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;
  }).fetch(`${encodeURIComponent(projectName)}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`, {
    method: "POST",
    body: JSON.stringify(wiql),
  });

  const refs = (result.workItems as { id: number; url: string }[] | undefined) ?? [];
  if (refs.length === 0) return [];

  // Batch-fetch details (max 200 per request)
  const ids = refs.map((r) => r.id);
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));

  const all: ADOWorkItem[] = [];
  for (const chunk of chunks) {
    const r = await (service as unknown as {
      fetch: (path: string, init?: RequestInit) => Promise<{ value: ADOWorkItem[] }>;
    }).fetch(
      `${encodeURIComponent(projectName)}/_apis/wit/workitems?ids=${chunk.join(",")}&api-version=${ADO_API_VERSION}&$expand=relations`,
    );
    all.push(...r.value);
  }
  return all;
}

export async function listDecisions(
  opts: QueryOpts,
): Promise<DevOpsDecisionItem[]> {
  const items = await queryWits(opts, ADO_DECISION_WIT_TYPE, ADO_FIELDS.decisionDate);
  return items.map((i) => decisionFromAdo(i, opts.org, opts.projectName));
}

export async function listRisks(
  opts: QueryOpts,
): Promise<DevOpsRiskItem[]> {
  const items = await queryWits(opts, ADO_RISK_WIT_TYPE, ADO_FIELDS.identifiedDate);
  // Server-side sort by riskScore desc, then identifiedDate desc
  const mapped = items.map((i) => riskFromAdo(i, opts.org, opts.projectName));
  return mapped.sort((a, b) => {
    const sa = scoreOrZero(a);
    const sb = scoreOrZero(b);
    if (sb !== sa) return sb - sa;
    return (b.identified_date ?? "").localeCompare(a.identified_date ?? "");
  });
}

function scoreOrZero(r: DevOpsRiskItem): number {
  if (!r.probability || !r.impact) return 0;
  const v = (l: RiskLevel | null) => (l === "High" ? 3 : l === "Medium" ? 2 : l === "Low" ? 1 : 0);
  return v(r.probability) * v(r.impact);
}
