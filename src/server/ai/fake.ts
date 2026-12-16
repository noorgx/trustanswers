// Deterministic stand-in models for CI and end-to-end tests (AI_PROVIDER=fake), where no GPU or
// API key exists. Embeddings: hashed bag of words. Drafter: quotes the top passage it was given.
// Answer quality is measured with real models in evals/, never with these.
import { createHash } from "node:crypto";
import type { EmbeddingModel, LanguageModel } from "ai";
import { MockEmbeddingModelV4, MockLanguageModelV4 } from "ai/test";

export function hashEmbed(text: string, dims = 1024): number[] {
  const v = new Array(dims).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9-]{3,}/g) ?? []) {
    v[createHash("md5").update(w).digest().readUInt16LE(0) % dims] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

export function fakeEmbeddingModel(): EmbeddingModel {
  return new MockEmbeddingModelV4({
    modelId: "fake-embedding",
    maxEmbeddingsPerCall: 64,
    doEmbed: async ({ values }) => ({ embeddings: values.map((v) => hashEmbed(v)), warnings: [] }),
  });
}

export function fakeDraftModel(override?: (firstPassage: string) => object): LanguageModel {
  return new MockLanguageModelV4({
    modelId: "fake-drafter",
    doGenerate: async (opts) => {
      const prompt = JSON.stringify(opts.prompt);
      const first = /\[1\] [^\\]*\\n([^\\]+)/.exec(prompt)?.[1] ?? "";
      const sentence = first.split(/(?<=\.)\s/)[0] ?? first;
      const quote = sentence.split(" ").slice(0, 8).join(" ");
      const body = override?.(first) ?? { citations: [{ source: 1, quote }], answer: sentence.slice(0, 400), confidence: 0.9, status: first ? "answered" : "insufficient" };
      return {
        content: [{ type: "text", text: JSON.stringify(body) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: { total: 400, noCache: 400, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 60, text: 60, reasoning: 0 } },
        warnings: [],
      };
    },
  });
}
