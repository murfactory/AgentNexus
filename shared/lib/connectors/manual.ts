import type { ConnectorDefinition } from "./types";

export const manualConnector: ConnectorDefinition = {
  type: "manual",
  label: "Manueller Upload",
  description: "Dateien werden direkt in der Kundenhub-Oberfläche hochgeladen. Kein automatischer Sync.",
  requiresAuth: false,
  implemented: true,
  async sync() {
    return {
      status: "skipped",
      itemsProcessed: 0,
      itemsSkipped: 0,
      chunksIndexed: 0,
      warnings: ["Manuelle Quellen werden beim Upload direkt indexiert."],
    };
  },
};
