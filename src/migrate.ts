// Applies drizzle/ migrations at deploy time (ECS one-off task or compose "migrate" service).
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
await migrate(drizzle({ client: pool }), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "drizzle" });
await pool.end();
console.log("migrations applied");
