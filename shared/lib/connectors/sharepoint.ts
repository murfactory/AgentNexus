import { indexContent, ensureIndexExists } from "@/app/api/knowledge-base/service";
import { indexManager } from "@/shared/lib/azure/index-manager";
import { SearchClient, AzureKeyCredential } from "@azure/search-documents";
import { updateCustomerSource } from "@/shared/lib/db/customer-sources-client";
import { resolveSharePointSite, getDriveDelta, downloadDriveItem, type DeltaItem } from "./graph/sharepoint-api";
import type { ConnectorDefinition, ConnectorSyncInput, ConnectorSyncOutput } from "./types";

interface SharepointConfig {
  siteId?: string;
  driveId?: string;
  webUrl?: string;
}

const BINARY_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // docx
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",       // xlsx
  "application/vnd.ms-excel",
  "application/msword",
  "image/png",
  "image/jpeg",
  "image/tiff",
  "image/bmp",
]);

function inferTypeTag(mimeType: string | undefined, name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) return "xlsx";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".md")) return "md";
  if (lower.endsWith(".txt")) return "txt";
  if (lower.match(/\.(png|jpe?g|tiff?|bmp)$/)) return "image";
  return "file";
}

/** Files we know how to ingest end-to-end. Anything else is counted as skipped. */
function isIngestible(item: DeltaItem): boolean {
  if (!item.file) return false;
  const name = item.name.toLowerCase();
  const allowed = [
    ".pdf", ".md", ".txt", ".json", ".xml", ".csv",
    ".docx", ".xlsx", ".xlsm",
    ".png", ".jpg", ".jpeg", ".tiff", ".tif", ".bmp",
    ".al", ".ts", ".js", ".html", ".css", ".yaml", ".yml",
  ];
  return allowed.some((ext) => name.endsWith(ext));
}

async function removeFromIndex(indexName: string, sourceName: string): Promise<number> {
  const client = new SearchClient(
    process.env.AZURE_SEARCH_ENDPOINT!,
    indexName,
    new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!),
  );
  const escaped = sourceName.replace(/'/g, "''");
  const toDelete: { id: string }[] = [];
  try {
    const r = await client.search("*", {
      filter: `metadata_source eq '${escaped}'`,
      top: 5000,
      select: ["id"],
    });
    for await (const hit of r.results) toDelete.push({ id: (hit.document as any).id });
  } catch {
    return 0;
  }
  if (toDelete.length === 0) return 0;
  for (let i = 0; i < toDelete.length; i += 1000) {
    try {
      await client.deleteDocuments(toDelete.slice(i, i + 1000));
    } catch {
      // best-effort cleanup
    }
  }
  return toDelete.length;
}

async function syncImpl(input: ConnectorSyncInput): Promise<ConnectorSyncOutput> {
  const { source, primaryIndex } = input;

  let config: SharepointConfig = {};
  if (source.config_json) {
    try {
      config = JSON.parse(source.config_json);
    } catch {
      config = {};
    }
  }

  // First run: resolve site + drive from the human-entered URL, cache in config.
  if (!config.driveId) {
    const resolved = await resolveSharePointSite(source.source_ref);
    config = { siteId: resolved.siteId, driveId: resolved.driveId, webUrl: resolved.webUrl };
    await updateCustomerSource(source.id, { config_json: JSON.stringify(config) });
  }

  await ensureIndexExists(() => {}, primaryIndex);
  const searchClient = indexManager.getClient(primaryIndex);

  const warnings: string[] = [];
  let itemsProcessed = 0;
  let itemsSkipped = 0;
  let chunksIndexed = 0;
  let deltaLink: string | null = null;

  // content_hash doubles as the delta cursor. Null = fresh full scan.
  let cursor: string | null = source.content_hash ?? null;

  // Walk pages until we hit the terminal @odata.deltaLink — the first run can
  // easily be >200 items, so we always loop instead of assuming a single page.
  // Hard stop after 50 pages to bound a runaway sync.
  for (let page = 0; page < 50; page++) {
    const delta = await getDriveDelta(config.driveId!, cursor);

    for (const item of delta.value) {
      // Skip the root / folders — we only care about files.
      if (!item.file) continue;

      if (item.deleted) {
        const removed = await removeFromIndex(primaryIndex, item.name);
        if (removed > 0) {
          itemsProcessed++;
        }
        continue;
      }

      if (!isIngestible(item)) {
        itemsSkipped++;
        continue;
      }

      try {
        const buffer = await downloadDriveItem(config.driveId!, item.id);
        const typeTag = inferTypeTag(item.file.mimeType, item.name);
        await indexContent(
          {
            name: item.name,
            content: BINARY_TYPES.has(item.file.mimeType ?? "") || typeTag === "pdf" || typeTag === "docx" || typeTag === "xlsx" || typeTag === "image"
              ? buffer
              : buffer.toString("utf-8"),
            type: typeTag,
            repoUrl: item.webUrl,
          },
          false,
          () => {}, // silent — cron logs enough
          searchClient,
        );
        itemsProcessed++;
        chunksIndexed++;
      } catch (e: any) {
        warnings.push(`${item.name}: ${e?.message ?? e}`.slice(0, 200));
        itemsSkipped++;
      }
    }

    if (delta["@odata.deltaLink"]) {
      deltaLink = delta["@odata.deltaLink"];
      break;
    }
    if (!delta["@odata.nextLink"]) {
      break;
    }
    cursor = delta["@odata.nextLink"];
  }

  return {
    status: warnings.length > 0 && itemsProcessed === 0 ? "error" : "success",
    itemsProcessed,
    itemsSkipped,
    chunksIndexed,
    contentHash: deltaLink,
    warnings: warnings.length > 0 ? warnings.slice(0, 20) : undefined,
    error: warnings.length > 0 && itemsProcessed === 0 ? warnings[0] : undefined,
  };
}

export const sharepointConnector: ConnectorDefinition = {
  type: "sharepoint",
  label: "SharePoint",
  description: "Synchronisiert Dokumente aus einer SharePoint-Site via Microsoft Graph (App-Only, Sites.Selected). Inkrementell per delta-Endpoint.",
  requiresAuth: true,
  implemented: true,
  async sync(input) {
    try {
      return await syncImpl(input);
    } catch (e: any) {
      return {
        status: "error",
        itemsProcessed: 0,
        itemsSkipped: 0,
        chunksIndexed: 0,
        error: e?.message ?? "SharePoint sync failed",
      };
    }
  },
};
