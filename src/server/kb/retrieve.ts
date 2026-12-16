// Hybrid retrieval inside one organization: pgvector cosine search and Postgres full-text
// search, merged with reciprocal rank fusion. Full text catches exact terms (AES-256, SOC 2);
// vectors catch paraphrases ("how fast do you tell customers about a breach").
import { embed } from "ai";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { embeddingModel, queryForEmbedding } from "../ai/models";

export interface Retrieved {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  heading: string | null;
  content: string;
  score: number;
}

const RRF_K = 60;
const CANDIDATES = 20;

export async function retrieve(orgId: string, question: string, topK = 6): Promise<Retrieved[]> {
  const { embedding } = await embed({ model: embeddingModel(), value: queryForEmbedding(question) });
  const vec = `[${embedding.join(",")}]`;
  const rows = await db.execute<{
    id: string;
    document_id: string;
    title: string;
    heading: string | null;
    content: string;
    score: number;
  }>(sql`
    with vec as (
      select c.id, row_number() over (order by c.embedding <=> ${vec}::vector) as r
      from chunks c join documents d on d.id = c.document_id
      where c.org_id = ${orgId} and d.deleted_at is null and d.status = 'ready'
      order by c.embedding <=> ${vec}::vector limit ${CANDIDATES}
    ),
    fts as (
      select c.id, row_number() over (order by ts_rank_cd(c.tsv, q) desc) as r
      from chunks c join documents d on d.id = c.document_id, websearch_to_tsquery('english', ${question}) q
      where c.org_id = ${orgId} and d.deleted_at is null and d.status = 'ready' and c.tsv @@ q
      order by ts_rank_cd(c.tsv, q) desc limit ${CANDIDATES}
    ),
    fused as (
      select id, sum(1.0 / (${RRF_K} + r)) as score from (select * from vec union all select * from fts) u group by id
    )
    select c.id, c.document_id, d.title, c.heading, c.content, f.score::float8 as score
    from fused f join chunks c on c.id = f.id join documents d on d.id = c.document_id
    order by f.score desc limit ${topK}
  `);
  return rows.rows.map((r) => ({
    chunkId: r.id,
    documentId: r.document_id,
    documentTitle: r.title,
    heading: r.heading,
    content: r.content,
    score: Number(r.score),
  }));
}
