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
  ProjectDecision,
  ProjectRisk,
  RiskImpact,
} from "../../types";

/**
 * Get an authenticated AzureDevOpsService scoped to the *projektplaner* tile.
 * The existing getAuthenticatedDevOpsService() helper is gated on the devops
 * tile, which projektplaner users may not have. We intentionally don't reuse
 * it here.
 *
 * If `accessToken` is provided explicitly, it bypasses the `auth()` call —
 * useful for fire-and-forget background work (e.g. the async PPT render after
 * a status save), where the request-scoped auth context may already be torn
 * down by the time the promise runs.
 */
export async function getDevOpsServiceForProjektplaner(
  opts: { accessToken?: string } = {},
): Promise<
  { service: AzureDevOpsService } | { error: { message: string; status: number } }
> {
  let token = opts.accessToken;
  if (!token) {
    const session = await auth();
    token = session?.accessToken;
  }
  if (!token) {
    return { error: { message: "no_devops_token", status: 401 } };
  }
  const org = process.env.AZURE_DEVOPS_ORG;
  if (!org) {
    return { error: { message: "AZURE_DEVOPS_ORG not configured", status: 500 } };
  }
  return { service: new AzureDevOpsService(token, org) };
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
    closed_date: (f["Microsoft.VSTS.Common.ClosedDate"] as string | undefined) ?? null,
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

// ──────────────────────────────────────────────────────────────
// PPT adapters
//
// The weekly-status PPT template was originally written against the DB-backed
// ProjectDecision / ProjectRisk shape. These helpers fetch from DevOps and
// adapt to that legacy shape so the template keeps working without changes.
// They never throw — if DevOps is unreachable or the project isn't linked,
// they return empty arrays and the PPT renders the slide without rows.
// ──────────────────────────────────────────────────────────────

function stripHtml(html: string | null): string | null {
  if (!html) return null;
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim() || null;
}

function impactFromLevel(l: RiskLevel | null): RiskImpact {
  if (l === "High") return "high";
  if (l === "Medium") return "medium";
  return "low";
}

function adaptDecisionForPpt(d: DevOpsDecisionItem): ProjectDecision {
  const isClosed = d.state !== "Proposed";
  // Prefer ADO ClosedDate; fallback to ChangedDate (the most recent edit, which
  // for a closed item is usually the close itself or a later edit).
  const closedAt = isClosed ? d.closed_date ?? d.changed_date : null;
  return {
    id: d.ado_id,
    project_id: "",
    decision_text: d.title,
    details: stripHtml(d.description_html),
    assignee_user_id: null,
    assignee_name: d.owner_display_name,
    due_date: d.decision_date,
    ado_id: d.ado_id,
    status: isClosed ? "closed" : "open",
    closed_at: closedAt,
    created_by: 0,
    created_at: d.changed_date,
  };
}

function adaptRiskForPpt(r: DevOpsRiskItem): ProjectRisk {
  // Risk state mapping: Open → open, Mitigating → mitigated, others → closed
  const status =
    r.state === "Open" ? "open"
    : r.state === "Mitigating" ? "mitigated"
    : "closed";
  return {
    id: r.ado_id,
    project_id: "",
    risk_text: r.title,
    details: stripHtml(r.description_html),
    impact: impactFromLevel(r.impact),
    mitigation: stripHtml(r.mitigation_plan_html),
    assignee_user_id: null,
    assignee_name: r.owner_display_name,
    ado_id: r.ado_id,
    status,
    created_by: 0,
    created_at: r.changed_date,
  };
}

/**
 * Decisions for PPT export, bucketed open vs. closed.
 * Open = State `Proposed`. Closed = everything else (Approved/Rejected/Superseded/Closed).
 */
export async function listDecisionsForPpt(
  devopsProjectName: string | null,
  devopsAreaPath: string | null,
  opts: { accessToken?: string } = {},
): Promise<{ open: ProjectDecision[]; closed: ProjectDecision[] }> {
  if (!devopsProjectName) return { open: [], closed: [] };

  const svc = await getDevOpsServiceForProjektplaner({ accessToken: opts.accessToken });
  if ("error" in svc) {
    console.warn("[ppt] DevOps service unavailable, decisions empty:", svc.error.message);
    return { open: [], closed: [] };
  }

  try {
    const items = await listDecisions({
      service: svc.service,
      org: process.env.AZURE_DEVOPS_ORG ?? "",
      projectName: devopsProjectName,
      areaPath: devopsAreaPath,
    });
    const open: ProjectDecision[] = [];
    const closed: ProjectDecision[] = [];
    for (const d of items) {
      const adapted = adaptDecisionForPpt(d);
      if (adapted.status === "open") open.push(adapted);
      else closed.push(adapted);
    }
    return { open, closed };
  } catch (err) {
    console.warn("[ppt] DevOps decisions query failed:", err);
    return { open: [], closed: [] };
  }
}

/**
 * Risks for PPT export — only "active" risks (Open + Mitigating).
 * Accepted/Transferred/Closed are filtered out.
 */
export async function listRisksForPpt(
  devopsProjectName: string | null,
  devopsAreaPath: string | null,
  opts: { accessToken?: string } = {},
): Promise<ProjectRisk[]> {
  if (!devopsProjectName) return [];

  const svc = await getDevOpsServiceForProjektplaner({ accessToken: opts.accessToken });
  if ("error" in svc) {
    console.warn("[ppt] DevOps service unavailable, risks empty:", svc.error.message);
    return [];
  }

  try {
    const items = await listRisks({
      service: svc.service,
      org: process.env.AZURE_DEVOPS_ORG ?? "",
      projectName: devopsProjectName,
      areaPath: devopsAreaPath,
    });
    return items
      .filter((r) => r.state === "Open" || r.state === "Mitigating")
      .map(adaptRiskForPpt);
  } catch (err) {
    console.warn("[ppt] DevOps risks query failed:", err);
    return [];
  }
}

// ──────────────────────────────────────────────────────────────
// Activities (open work items, NOT Decision/Risk) for PPT slide 5
// ──────────────────────────────────────────────────────────────

export interface PptActivity {
  id: number;
  area: string;
  title: string;
  state: string;
  assignee: string;
}

const ACTIVITY_WIT_TYPES = ["Task", "Bug", "User Story"] as const;
const ACTIVITY_DONE_STATES = ["Done", "Closed", "Removed", "Resolved"] as const;

/**
 * Open ADO work items for PPT slide 5. Filtered to types that represent
 * day-to-day work (Task/Bug/User Story) — Decision/Risk/Epic/Feature are
 * deliberately excluded (they're either on other slides or too high-level
 * for a weekly status). Returns empty array on any failure so PPT export
 * never fails because of this slide.
 */
export async function listActivitiesForPpt(
  devopsProjectName: string | null,
  devopsAreaPath: string | null,
  opts: { accessToken?: string } = {},
): Promise<PptActivity[]> {
  if (!devopsProjectName) return [];

  const svc = await getDevOpsServiceForProjektplaner({ accessToken: opts.accessToken });
  if ("error" in svc) {
    console.warn("[ppt] DevOps service unavailable, activities empty:", svc.error.message);
    return [];
  }

  try {
    const escapedProject = devopsProjectName.replace(/'/g, "''");
    const typeClause = ACTIVITY_WIT_TYPES
      .map((t) => `'${t}'`)
      .join(", ");
    const doneClause = ACTIVITY_DONE_STATES
      .map((s) => `'${s}'`)
      .join(", ");
    const areaClause = devopsAreaPath
      ? `AND [System.AreaPath] UNDER '${devopsAreaPath.replace(/'/g, "''")}'`
      : "";
    const wiql = {
      query: `SELECT [System.Id] FROM WorkItems
              WHERE [System.TeamProject] = '${escapedProject}'
                AND [System.WorkItemType] IN (${typeClause})
                ${areaClause}
                AND [System.State] NOT IN (${doneClause})
              ORDER BY [System.AreaPath], [System.State]`,
    };

    const result = await (svc.service as unknown as {
      fetch: (path: string, init?: RequestInit) => Promise<Record<string, unknown>>;
    }).fetch(`${encodeURIComponent(devopsProjectName)}/_apis/wit/wiql?api-version=${ADO_API_VERSION}`, {
      method: "POST",
      body: JSON.stringify(wiql),
    });

    const refs = (result.workItems as { id: number; url: string }[] | undefined) ?? [];
    if (refs.length === 0) return [];

    const ids = refs.map((r) => r.id);
    const chunks: number[][] = [];
    for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));

    const all: ADOWorkItem[] = [];
    for (const chunk of chunks) {
      const r = await (svc.service as unknown as {
        fetch: (path: string, init?: RequestInit) => Promise<{ value: ADOWorkItem[] }>;
      }).fetch(
        `${encodeURIComponent(devopsProjectName)}/_apis/wit/workitems?ids=${chunk.join(",")}&api-version=${ADO_API_VERSION}`,
      );
      all.push(...r.value);
    }

    return all.map((item) => {
      const f = item.fields as Record<string, unknown>;
      const assignedTo = f["System.AssignedTo"] as
        | { displayName?: string }
        | string
        | undefined;
      const assignee = typeof assignedTo === "object"
        ? assignedTo?.displayName ?? "—"
        : "—";
      // Last segment of the area path is the readable area name
      const fullArea = String(f["System.AreaPath"] ?? "");
      const area = fullArea.includes("\\") ? fullArea.split("\\").slice(-1)[0] : fullArea;
      return {
        id: item.id,
        area,
        title: String(f["System.Title"] ?? "Untitled"),
        state: String(f["System.State"] ?? ""),
        assignee,
      };
    });
  } catch (err) {
    console.warn("[ppt] DevOps activities query failed:", err);
    return [];
  }
}
