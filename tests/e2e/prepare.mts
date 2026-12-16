// Fresh e2e database before Playwright starts the servers (webServer starts before globalSetup).
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const url = new URL(process.env.E2E_DATABASE_URL ?? "postgresql://app:app_local_only@127.0.0.1:54460/trustanswers_e2e");
const name = url.pathname.slice(1);
const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
await admin.query(`drop database if exists "${name}" with (force)`);
await admin.query(`create database "${name}"`);
await admin.end();
const pool = new pg.Pool({ connectionString: url.toString() });
await migrate(drizzle({ client: pool }), { migrationsFolder: "drizzle" });
await pool.end();
console.log(`e2e database ${name} ready`);
