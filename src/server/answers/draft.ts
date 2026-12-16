// Drafts one answer from retrieved passages, then checks it. The model may only cite the
// passages it was given, and every quote must appear in the cited passage word for word
// (after whitespace and case folding). Answers that fail a check go to review, never out.
import { generateText, Output } from "ai";
import type { z } from "zod";
import type { Citation } from "@/db/schema";
import { type DraftModel, draftModel } from "../ai/models";
import type { Retrieved } from "../kb/retrieve";
import { MAX_WORDS, PROMPTS, type PromptVersion, promptVersion } from "./prompts";

export const draftSchema = PROMPTS.v1.schema;
export type RawDraft = z.infer<typeof draftSchema>;

export interface CheckedDraft {
  answer: string;
  confidence: number;
  citations: Citation[];
  needsReview: boolean;
  problems: string[];
}

export const REVIEW_BELOW = 0.7;
export { MAX_WORDS };
const NO_EVIDENCE = "Not covered by the current knowledge base. Add the relevant policy or answer manually.";

export function formatPassages(passages: Retrieved[]): string {
  return passages
    .map((p, i) => `[${i + 1}] ${p.documentTitle}${p.heading ? ` > ${p.heading}` : ""}\n${p.content}`)
    .join("\n\n");
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

export function checkDraft(raw: RawDraft, passages: Retrieved[]): CheckedDraft {
  const problems: string[] = [];
  if (raw.status === "insufficient") {
    return { answer: raw.answer.trim() || NO_EVIDENCE, confidence: 0, citations: [], needsReview: true, problems: ["insufficient evidence"] };
  }
  const citations: Citation[] = [];
  for (const c of raw.citations) {
    // Sentence-end punctuation is the model's, not the policy's: "merge." matches "merge,".
    const quote = c.quote.trim().replace(/[.,;:]+$/, "");
    if (!quote) continue;
    // The quote must be verbatim in a provided passage. A wrong passage number alone is not
    // invention: if the quote is in another provided passage, cite that one instead.
    const cited = passages[c.source - 1];
    const p = cited && fold(cited.content).includes(fold(quote)) ? cited : passages.find((x) => fold(x.content).includes(fold(quote)));
    if (!p) {
      problems.push(`quote not found in any passage: "${quote.slice(0, 80)}"`);
      continue;
    }
    if (!citations.some((x) => x.chunkId === p.chunkId && x.quote === quote)) {
      citations.push({ chunkId: p.chunkId, documentId: p.documentId, documentTitle: p.documentTitle, quote });
    }
  }
  if (citations.length === 0) problems.push("no verified citation");
  const words = raw.answer.trim().split(/\s+/).filter(Boolean).length;
  if (words > MAX_WORDS) problems.push(`answer has ${words} words (max ${MAX_WORDS})`);
  if (/\u2014/.test(raw.answer)) problems.push("contains an em dash");
  if (!raw.answer.trim()) problems.push("empty answer");

  // A failed check caps confidence so the reviewer sees it first.
  const confidence = problems.length ? Math.min(raw.confidence, 0.3) : raw.confidence;
  const answer = raw.answer.trim().replace(/\s*\u2014\s*/g, ", ");
  return { answer, confidence: Math.round(confidence * 100) / 100, citations, needsReview: problems.length > 0 || confidence < REVIEW_BELOW, problems };
}

export interface DraftResult extends CheckedDraft {
  model: string;
  prompt: PromptVersion;
  inputTokens: number;
  outputTokens: number;
}

export async function draftAnswer(
  question: string,
  passages: Retrieved[],
  m: DraftModel = draftModel(),
  version: PromptVersion = promptVersion(),
): Promise<DraftResult> {
  if (passages.length === 0) {
    return { answer: NO_EVIDENCE, confidence: 0, citations: [], needsReview: true, problems: ["no passages"], model: m.id, prompt: version, inputTokens: 0, outputTokens: 0 };
  }
  const p = PROMPTS[version];
  const res = await generateText({
    model: m.model,
    instructions: p.instructions,
    prompt: `Passages:\n\n${formatPassages(passages)}\n\nQuestion: ${question}`,
    output: Output.object({ schema: p.schema as typeof draftSchema }),
    providerOptions: m.providerOptions,
    maxOutputTokens: 1024,
    maxRetries: 2,
  });
  const checked = checkDraft(res.output, passages);
  return { ...checked, model: m.id, prompt: version, inputTokens: res.usage.inputTokens ?? 0, outputTokens: res.usage.outputTokens ?? 0 };
}
