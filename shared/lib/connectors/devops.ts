import type { ConnectorDefinition } from "./types";

export const devopsConnector: ConnectorDefinition = {
  type: "devops",
  label: "Azure DevOps",
  description: "Synchronisiert Work Items, Wiki-Seiten und Pull-Request-Beschreibungen aus einem ADO-Projekt.",
  requiresAuth: true,
  implemented: false,
  async sync() {
    return {
      status: "error",
      itemsProcessed: 0,
      itemsSkipped: 0,
      chunksIndexed: 0,
      error: "Azure-DevOps-Connector ist noch nicht implementiert. Geplant in M3.",
    };
  },
};
