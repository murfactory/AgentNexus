import type { ConnectorType, CustomerSource, SyncStatus } from "../db/customer-sources-client";

export interface ConnectorSyncInput {
  source: CustomerSource;
  primaryIndex: string;
  triggeredBy: "cron" | "manual";
}

export interface ConnectorSyncOutput {
  status: SyncStatus;
  itemsProcessed: number;
  itemsSkipped: number;
  chunksIndexed: number;
  contentHash?: string | null;
  warnings?: string[];
  error?: string;
}

export interface ConnectorDefinition {
  type: ConnectorType;
  label: string;
  description: string;
  requiresAuth: boolean;
  implemented: boolean;
  sync(input: ConnectorSyncInput): Promise<ConnectorSyncOutput>;
}
