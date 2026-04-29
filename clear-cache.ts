import { config } from "dotenv";
config({ path: ".env.local" });
import { getPool } from "./shared/lib/db/sql-client";

async function clear() {
    const pool = await getPool();
    await pool.request().query("DELETE FROM AzureCostSnapshots");
    console.log("Cache cleared!");
    process.exit(0);
}

clear().catch(console.error);
