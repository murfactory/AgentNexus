import type { ConnectorType } from "../db/customer-sources-client";
import type { ConnectorDefinition } from "./types";
import { manualConnector } from "./manual";
import { sharepointConnector } from "./sharepoint";
import { teamsConnector } from "./teams";
import { devopsConnector } from "./devops";
import { githubConnector } from "./github";

const REGISTRY: Record<ConnectorType, ConnectorDefinition> = {
  manual: manualConnector,
  sharepoint: sharepointConnector,
  teams: teamsConnector,
  devops: devopsConnector,
  github: githubConnector,
};

export function getConnector(type: ConnectorType): ConnectorDefinition {
  const c = REGISTRY[type];
  if (!c) throw new Error(`Unknown connector type: ${type}`);
  return c;
}

export function listConnectors(): ConnectorDefinition[] {
  return Object.values(REGISTRY);
}
