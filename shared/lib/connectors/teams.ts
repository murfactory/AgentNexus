import type { ConnectorDefinition } from "./types";

export const teamsConnector: ConnectorDefinition = {
  type: "teams",
  label: "Microsoft Teams",
  description: "Synchronisiert Nachrichten und Dateien aus einem Teams-Kanal via Microsoft Graph.",
  requiresAuth: true,
  implemented: false,
  async sync() {
    return {
      status: "error",
      itemsProcessed: 0,
      itemsSkipped: 0,
      chunksIndexed: 0,
      error: "Teams-Connector ist noch nicht implementiert. Geplant in M3.",
    };
  },
};
