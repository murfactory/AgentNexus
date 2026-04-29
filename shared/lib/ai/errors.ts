/**
 * Domain errors for AI / LLM call paths.
 *
 * Centralised so callers can `instanceof` check without importing from the
 * specific resolver/service that produced them, and so future error types
 * (e.g. ModelNotInRegistry, KnowledgeIndexUnavailable) live in one place.
 */

import { NextResponse } from 'next/server';

export class TileAiDisabledError extends Error {
    constructor(public readonly tileKey: string) {
        super(`Tile "${tileKey}" hat KI-Funktionen deaktiviert (TileAiSettings.enabled = 0).`);
        this.name = 'TileAiDisabledError';
    }
}

/**
 * Build a 423 Locked response for a disabled tile. Use directly when the
 * route hasn't entered a try/catch yet (e.g. early `if (!cfg.enabled)`).
 */
export function tileAiDisabledResponse(tileKey: string): NextResponse {
    return NextResponse.json(
        { error: new TileAiDisabledError(tileKey).message },
        { status: 423 },
    );
}

/**
 * Convert a caught error into a 423 response when it's a `TileAiDisabledError`,
 * otherwise return `null` so the caller can fall through to its generic
 * 500-handler. Keeps the API-route catch blocks symmetric across tiles.
 */
export function handleTileAiError(err: unknown): NextResponse | null {
    if (err instanceof TileAiDisabledError) {
        return tileAiDisabledResponse(err.tileKey);
    }
    return null;
}
