export interface ALObject {
  id: number;
  type: "Table" | "Page" | "PageExtension" | "TableExtension" | "Codeunit" | "Enum";
  name: string;
  description: string;
}

export type InteractionState = "idle" | "drafting" | "blueprint" | "generating";
