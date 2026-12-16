// Drafts one answer against an org's knowledge base with the configured models. Usage: tsx scripts/try-draft.ts "<question>"
import { sql } from "drizzle-orm";
import { db, pool } from "../src/db/client";
import { draftAnswer } from "../src/server/answers/draft";
import { retrieve } from "../src/server/kb/retrieve";

const question = process.argv[2] ?? "Is customer data encrypted at rest?";
const [org] = (await db.execute<{ org_id: string }>(sql`select org_id from chunks limit 1`)).rows;
const t0 = Date.now();
const passages = await retrieve(org.org_id, question);
const t1 = Date.now();
const d = await draftAnswer(question, passages);
console.log(JSON.stringify({ retrieveMs: t1 - t0, draftMs: Date.now() - t1, top: passages.map((p) => p.heading).slice(0, 3), ...d }, null, 1));
await pool.end();
