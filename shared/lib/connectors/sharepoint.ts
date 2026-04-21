import type { ConnectorDefinition } from "./types";

export const sharepointConnector: ConnectorDefinition = {
  type: "sharepoint",
  label: "SharePoint",
  description: "Synchronisiert Dokumente aus einer SharePoint-Site oder Dokumentbibliothek via Microsoft Graph.",
  requiresAuth: true,
  implemented: false,
  async sync() {
    return {
      status: "error",
      itemsProcessed: 0,
      itemsSkipped: 0,
      chunksIndexed: 0,
      error: "SharePoint-Connector ist noch nicht implementiert. Folgt in M1b.",
    };
  },
};
