/**
 * Domain errors for AI / LLM call paths.
 *
 * Centralised so callers can `instanceof` check without importing from the
 * specific resolver/service that produced them, and so future error types
 * (e.g. ModelNotInRegistry, KnowledgeIndexUnavailable) live in one place.
 */

export class TileAiDisabledError extends Error {
    constructor(public readonly tileKey: string) {
        super(`Tile "${tileKey}" hat KI-Funktionen deaktiviert (TileAiSettings.enabled = 0).`);
        this.name = 'TileAiDisabledError';
    }
}
