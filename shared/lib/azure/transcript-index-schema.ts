import { SearchIndex } from "@azure/search-documents";

export const MEETING_TRANSCRIPTS_SHARED_INDEX = "meeting-transcripts-shared";

// Felder die zusätzlich zum bestehenden chunk-schema von Transcripten gebraucht werden.
// Werden auch in Customer-Indizes als optional ergänzt.
export const TRANSCRIPT_EXTRA_FIELDS = [
  { name: "transcript_id",  type: "Edm.String",         filterable: true,  searchable: false },
  { name: "customer_slug",  type: "Edm.String",         filterable: true,  searchable: false },
  { name: "occurred_at",    type: "Edm.DateTimeOffset", filterable: true,  sortable: true },
  { name: "uploaded_by",    type: "Edm.String",         filterable: true,  searchable: false },
] as const;

/**
 * Builds the index definition for the global shared meeting-transcripts index.
 *
 * Field notes vs. existing customer-chunk index (CHUNK_INDEX_FIELDS in service.ts):
 * - vectorSearchDimensions: 3072 — matches existing customer indices (text-embedding-3-large)
 * - vectorSearch profile name: "default-profile" / algorithm "default-hnsw" — intentionally
 *   different from customer indices ("my-vector-profile" / "my-hnsw-algo") because this is a
 *   standalone index, not a customer-chunk index. Federated search across them uses the same
 *   embedding model so scores are comparable.
 * - content field uses analyzerName "de.microsoft" for German-language transcript content.
 *   Customer-chunk indices do not set an explicit analyzer (default standard).
 * - Extra fields (transcript_id, customer_slug, occurred_at, uploaded_by) are specific to
 *   transcripts and are also augmented onto customer indices via
 *   ensureTranscriptFieldsOnCustomerIndex().
 */
export function buildTranscriptSharedIndex(): Pick<SearchIndex, "name" | "fields" | "vectorSearch"> {
  return {
    name: MEETING_TRANSCRIPTS_SHARED_INDEX,
    fields: [
      { name: "id",                  type: "Edm.String",              key: true,       filterable: true },
      { name: "content",             type: "Edm.String",              searchable: true, analyzerName: "de.microsoft" },
      {
        name: "content_vector",
        type: "Collection(Edm.Single)",
        searchable: true,
        vectorSearchDimensions: 3072,
        vectorSearchProfileName: "default-profile",
      },
      { name: "metadata_source",     type: "Edm.String",              filterable: true, searchable: true },
      { name: "metadata_object",     type: "Edm.String",              filterable: true, searchable: true },
      { name: "metadata_type",       type: "Edm.String",              filterable: true },
      { name: "metadata_line_start", type: "Edm.Int32",               filterable: true },
      { name: "metadata_line_end",   type: "Edm.Int32",               filterable: true },
      ...TRANSCRIPT_EXTRA_FIELDS.map((f) => ({ ...f })),
    ],
    vectorSearch: {
      algorithms: [{ name: "default-hnsw", kind: "hnsw" }],
      profiles: [{ name: "default-profile", algorithmConfigurationName: "default-hnsw" }],
    },
  } as any;
}
