import sql from 'mssql';
import { getPool } from './sql-client';

/**
 * Raw row shape from the `TileAiSettings` table. NULL columns mean "fall back
 * to code default at resolve time" — see `shared/lib/ai/tile-ai-config.ts`.
 */
export interface TileAiSettingsRow {
    tile_key: string;
    model: string | null;
    system_prompt: string | null;
    temperature: number | null;
    knowledge_index: string | null;
    config_json: string | null;
    enabled: boolean;
    updated_by: string;
    updated_at: Date;
}

export interface TileAiSettingsUpsert {
    tile_key: string;
    model: string | null;
    system_prompt: string | null;
    temperature: number | null;
    knowledge_index: string | null;
    config_json: string | null;
    enabled: boolean;
    updated_by: string;
}

export async function getTileAiSettings(tileKey: string): Promise<TileAiSettingsRow | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('tile_key', sql.NVarChar(64), tileKey)
        .query(`SELECT TOP 1 * FROM TileAiSettings WHERE tile_key = @tile_key`);
    return (r.recordset[0] as TileAiSettingsRow | undefined) ?? null;
}

export async function getAllTileAiSettings(): Promise<TileAiSettingsRow[]> {
    const pool = await getPool();
    const r = await pool.request().query(
        `SELECT * FROM TileAiSettings ORDER BY tile_key`
    );
    return r.recordset as TileAiSettingsRow[];
}

export async function upsertTileAiSettings(input: TileAiSettingsUpsert): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('tile_key', sql.NVarChar(64), input.tile_key)
        .input('model', sql.NVarChar(64), input.model)
        .input('system_prompt', sql.NVarChar(sql.MAX), input.system_prompt)
        .input('temperature', sql.Float, input.temperature)
        .input('knowledge_index', sql.NVarChar(120), input.knowledge_index)
        .input('config_json', sql.NVarChar(sql.MAX), input.config_json)
        .input('enabled', sql.Bit, input.enabled)
        .input('updated_by', sql.NVarChar(255), input.updated_by)
        .query(`
            MERGE TileAiSettings AS target
            USING (SELECT @tile_key AS tile_key) AS src
              ON target.tile_key = src.tile_key
            WHEN MATCHED THEN
                UPDATE SET
                    model           = @model,
                    system_prompt   = @system_prompt,
                    temperature     = @temperature,
                    knowledge_index = @knowledge_index,
                    config_json     = @config_json,
                    enabled         = @enabled,
                    updated_by      = @updated_by,
                    updated_at      = GETUTCDATE()
            WHEN NOT MATCHED THEN
                INSERT (tile_key, model, system_prompt, temperature, knowledge_index,
                        config_json, enabled, updated_by, updated_at)
                VALUES (@tile_key, @model, @system_prompt, @temperature, @knowledge_index,
                        @config_json, @enabled, @updated_by, GETUTCDATE());
        `);
}

export async function deleteTileAiSettings(tileKey: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('tile_key', sql.NVarChar(64), tileKey)
        .query(`DELETE FROM TileAiSettings WHERE tile_key = @tile_key`);
}
