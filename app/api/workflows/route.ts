import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import sql from "mssql";

export async function GET(req: NextRequest) {
    try {
        const pool = await getPool();
        const result = await pool.request().query("SELECT * FROM Workflows ORDER BY updatedAt DESC");
        return NextResponse.json(result.recordset);
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { id, name, description, nodes, edges, createdBy } = await req.json();
        
        // Basic validation
        if (!id || !name) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        const graphJson = JSON.stringify({ nodes, edges });
        const pool = await getPool();
        
        // Check if exists using query first (or merge)
        // Usually we use MERGE in SQL or simple UPSERT logic
        const exists = await pool.request()
            .input("id", sql.NVarChar, id)
            .query("SELECT id FROM Workflows WHERE id = @id");
            
        if (exists.recordset.length > 0) {
            // Update
             await pool.request()
                .input("id", sql.NVarChar, id)
                .input("name", sql.NVarChar, name)
                .input("description", sql.NVarChar, description || "")
                .input("graphJson", sql.NVarChar, graphJson)
                .input("updatedAt", sql.DateTime2, new Date())
                .query(`
                    UPDATE Workflows 
                    SET name = @name, description = @description, graphJson = @graphJson, updatedAt = @updatedAt 
                    WHERE id = @id
                `);
        } else {
            // Insert
            await pool.request()
                .input("id", sql.NVarChar, id)
                .input("name", sql.NVarChar, name)
                .input("description", sql.NVarChar, description || "")
                .input("graphJson", sql.NVarChar, graphJson)
                .input("createdBy", sql.NVarChar, createdBy || "system")
                .query(`
                    INSERT INTO Workflows (id, name, description, graphJson, createdBy) 
                    VALUES (@id, @name, @description, @graphJson, @createdBy)
                `);
        }

        return NextResponse.json({ success: true, id });

    } catch (e: any) {
        console.error("Save Workflow Error", e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
