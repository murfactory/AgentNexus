export type SourceType = 'github_al' | 'documentation_pdf' | 'bc_standard' | 'supporting_doc';
export type ChunkType = 'raw_code' | 'semantic_summary' | 'procedure_logic' | 'documentation_text' | 'full_file' | 'function' | 'class' | 'module_header';

export interface IngestionMetadata {
  repoUrl?: string;
  commitSha?: string;
  filePath: string;
  fileName: string;
  lines?: { start: number; end: number };
  lastModified?: string;
  author?: string;
}

export interface EnterpriseHygiene {
  piiScrubbed: boolean;
  containsSensitiveData: boolean;
  originalHash: string; // For change tracking
}

export interface ALDependency {
  id: string; // App ID
  name: string;
  publisher: string;
  version: string;
}

export interface ProcessedDocument {
  id: string; // Unique ID (e.g. SHA256 of path)
  content: string;
  sourceType: SourceType;
  metadata: IngestionMetadata;
  hygiene: EnterpriseHygiene;
  dependencies: ALDependency[]; // Extracted from app.json
  alObjectInfo?: {
    type: string; // "Table", "Page", etc.
    id: number;
    name: string;
    extendedObjectId?: number; // For TableExtension
    extendedObjectName?: string; 
  };
}

export interface SearchChunk {
  id: string;
  documentId: string;
  content: string; // The text to vectorise
  embedding?: number[];
  chunkType: ChunkType;
  metadata: IngestionMetadata & {
    semanticDescription?: string; // AI generated summary for this chunk
    relatedObjectIds?: string[]; // IDs of other objects this chunk refers to
  };
}
