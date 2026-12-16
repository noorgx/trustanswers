// Which model drafts answers and which embeds text. Locally: qwen3.5:4b and
// qwen3-embedding:0.6b on Ollama. In production: Claude for drafting (AI_PROVIDER=anthropic).
import { anthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { EmbeddingModel, LanguageModel } from "ai";
import { env } from "../env";
import { fakeDraftModel, fakeEmbeddingModel } from "./fake";

// supportsStructuredOutputs sends the JSON schema as response_format, so Ollama constrains decoding to it.
const ollama = createOpenAICompatible({ name: "ollama", baseURL: env.OLLAMA_BASE_URL, includeUsage: true, supportsStructuredOutputs: true });
const embeddings = createOpenAICompatible({ name: "embeddings", baseURL: env.EMBEDDING_BASE_URL ?? env.OLLAMA_BASE_URL });

export interface DraftModel {
  id: string;
  model: LanguageModel;
  // qwen3.5 thinks by default and can spend every token on it; "none" turns that off.
  // temperature 0 and a fixed seed make local runs and evals repeatable (Claude takes neither).
  providerOptions: Record<string, Record<string, string | number>>;
  usdPerMTok: { input: number; output: number };
}

// Tests swap in mock models here; production code never calls it.
const overrides: { draft?: DraftModel; embedding?: EmbeddingModel } = {};
export function setModelsForTests(o: { draft?: DraftModel; embedding?: EmbeddingModel }) {
  Object.assign(overrides, o);
}

export function draftModel(): DraftModel {
  if (overrides.draft) return overrides.draft;
  if (env.AI_PROVIDER === "fake") return { id: "fake-drafter", model: fakeDraftModel(), providerOptions: {}, usdPerMTok: { input: 0, output: 0 } };
  if (env.AI_PROVIDER === "anthropic") {
    const id = env.AI_MODEL ?? "claude-opus-5-5";
    return { id, model: anthropic(id), providerOptions: {}, usdPerMTok: { input: 4, output: 20 } };
  }
  const id = env.AI_MODEL ?? "qwen3.5:4b";
  return { id, model: ollama(id), providerOptions: { ollama: { reasoning_effort: "none", temperature: 0, seed: 7 } }, usdPerMTok: { input: 0, output: 0 } };
}

export function embeddingModel(): EmbeddingModel {
  if (overrides.embedding) return overrides.embedding;
  if (env.AI_PROVIDER === "fake") return fakeEmbeddingModel();
  return embeddings.embeddingModel(env.EMBEDDING_MODEL);
}

// qwen3-embedding wants an instruction on the query side only.
export const queryForEmbedding = (q: string) =>
  `Instruct: Given a security questionnaire question, retrieve policy passages that answer it\nQuery: ${q}`;
