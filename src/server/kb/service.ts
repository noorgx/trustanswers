import { embedMany } from "ai";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLog, chunks, documents } from "@/db/schema";
import { embeddingModel } from "../ai/models";
import { track } from "../analytics";
import type { OrgContext } from "../context";
import { invalid, notFound } from "../errors";
import { enqueueIngest } from "../jobs/queue";
import { chunkMarkdown } from "./chunk";

export const MAX_DOCUMENT_BYTES = 512 * 1024;
const EMBED_BATCH = 32;

export async function listDocuments(orgId: string) {
  return db
    .select({
      id: documents.id,
      title: documents.title,
      filename: documents.filename,
      status: documents.status,
      chunkCount: documents.chunkCount,
      error: documents.error,
      createdAt: documents.createdAt,
    })
    .from(documents)
    .where(and(eq(documents.orgId, orgId), isNull(documents.deletedAt)))
    .orderBy(desc(documents.createdAt));
}

export async function addDocument(ctx: OrgContext, input: { title: string; filename: string; content: string }) {
  const content = input.content.trim();
  if (!content) throw invalid("The file is empty.");
  if (Buffer.byteLength(content) > MAX_DOCUMENT_BYTES) throw invalid("Files are limited to 512 KB of text.");
  if (!/\.(md|markdown|txt)$/i.test(input.filename)) throw invalid("Upload Markdown or plain text (.md, .txt).");
  const [doc] = await db
    .insert(documents)
    .values({ orgId: ctx.orgId, title: input.title.trim() || input.filename, filename: input.filename, content, createdBy: ctx.userId })
    .returning({ id: documents.id });
  await db.insert(auditLog).values({ orgId: ctx.orgId, actorId: ctx.userId, action: "document.added", entity: "document", entityId: doc.id });
  await enqueueIngest(doc.id);
  await track("document_uploaded", { orgId: ctx.orgId, userId: ctx.userId }, { bytes: Buffer.byteLength(content) });
  return doc.id;
}

export async function deleteDocument(ctx: OrgContext, id: string) {
  const res = await db
    .update(documents)
    .set({ deletedAt: new Date() })
    .where(and(eq(documents.id, id), eq(documents.orgId, ctx.orgId), isNull(documents.deletedAt)))
    .returning({ id: documents.id });
  if (res.length === 0) throw notFound("Document");
  await db.insert(auditLog).values({ orgId: ctx.orgId, actorId: ctx.userId, action: "document.deleted", entity: "document", entityId: id });
}

// Job: chunk, embed, replace the document's passages in one transaction. Running it twice
// leaves the same passages (delete then insert), so a retry after a crash is safe.
export async function ingestDocument(documentId: string): Promise<number> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId));
  if (!doc || doc.deletedAt) return 0;
  const passages = chunkMarkdown(doc.content);
  if (passages.length === 0) throw new Error("No text found in the document.");
  const vectors: number[][] = [];
  for (let i = 0; i < passages.length; i += EMBED_BATCH) {
    const batch = passages.slice(i, i + EMBED_BATCH);
    const { embeddings } = await embedMany({
      model: embeddingModel(),
      values: batch.map((p) => `${doc.title}${p.heading ? ` > ${p.heading}` : ""}\n${p.content}`),
    });
    vectors.push(...embeddings);
  }
  await db.transaction(async (tx) => {
    await tx.delete(chunks).where(eq(chunks.documentId, doc.id));
    await tx.insert(chunks).values(
      passages.map((p, i) => ({ documentId: doc.id, orgId: doc.orgId, ord: p.ord, heading: p.heading, content: p.content, embedding: vectors[i] })),
    );
    await tx.update(documents).set({ status: "ready", chunkCount: passages.length, error: null }).where(eq(documents.id, doc.id));
  });
  return passages.length;
}

export async function markDocumentFailed(documentId: string, error: string) {
  await db.update(documents).set({ status: "failed", error }).where(eq(documents.id, documentId));
}
