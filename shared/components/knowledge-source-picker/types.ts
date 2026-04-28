export interface KnowledgeSelection {
  customerHubs: string[];
  sharedHubs: string[];
  transcriptIds: string[];
  inlineFiles: Array<{ name: string; rawText: string; tokens: number }>;
}

export const EMPTY_SELECTION: KnowledgeSelection = {
  customerHubs: [],
  sharedHubs: [],
  transcriptIds: [],
  inlineFiles: [],
};
