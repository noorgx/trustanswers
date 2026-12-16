# 0003. Retrieval: pgvector and Postgres full text in one query

Date: 2026-12-16. Status: accepted.

## Context
Policy packs are small (tens to hundreds of passages per org). Questions mix exact terms (AES-256, SOC 2, RTO) and paraphrase.

## Options
- Vector DB service (Qdrant, Pinecone): another system to run, back up and keep in step with org deletes.
- pgvector only: misses exact terms.
- Full text only: misses paraphrase.
- pgvector HNSW and `tsvector` GIN, fused with reciprocal rank fusion (k = 60) in one SQL statement, filtered by `org_id`.

## Decision
The hybrid in Postgres 17 with pgvector 1.0. Embeddings: `qwen3-embedding:0.6b` (1024 dims), served by Ollama locally and as an ECS sidecar.

## Consequences
- Tenant isolation is a `WHERE org_id =` in the same query, covered by a test.
- Retrieval p50 is about 70 ms, including the query embedding.
