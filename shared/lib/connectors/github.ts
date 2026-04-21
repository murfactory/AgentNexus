import type { ConnectorDefinition } from "./types";

export const githubConnector: ConnectorDefinition = {
  type: "github",
  label: "GitHub",
  description: "Synchronisiert Repositories (Code, READMEs, Issues) aus einer GitHub-Org.",
  requiresAuth: true,
  implemented: false,
  async sync() {
    return {
      status: "error",
      itemsProcessed: 0,
      itemsSkipped: 0,
      chunksIndexed: 0,
      error: "GitHub-Connector ist noch nicht implementiert. Geplant in M3.",
    };
  },
};
