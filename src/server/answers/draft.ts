// Drafts one answer from retrieved passages, then checks it. The model may only cite the
// passages it was given, and every quote must appear in the cited passage word for word
// (after whitespace and case folding). Answers that fail a check go to review, never out.
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Citation } from "@/db/schema";
import { type DraftModel, draftModel } from "../ai/models";
import type { Retrieved } from "../kb/retrieve";

export const draftSchema = z.object({
  status: z.enum(["answered", "insufficient"]),
  answer: z.string(),
  confidence: z.number().min(0).max(1),
  citations: z.array(z.object({ source: z.number().int(), quote: z.string() })),
});
export type RawDraft = z.infer<typeof draftSchema>;

export interface CheckedDraft {
  answer: string;
  confidence: number;
  citations: Citation[];
  needsReview: boolean;
  problems: string[];
}

export const REVIEW_BELOW = 0.7;
export const MAX_WORDS = 120;
const NO_EVIDENCE = "Not covered by the current knowledge base. Add the relevant policy or answer manually.";

const INSTRUCTIONS = `You answer security questionnaires for a software vendor, using only the numbered policy passages provided.
Rules:
- Answer in the vendor's voice ("We ..."), plainly, in at most ${MAX_WORDS} words. Start with Yes or No when the question is yes/no.
- Every claim must come from the passages. Do not add certifications, numbers, tools or time frames that are not in them.
- Cite each passage you used: its number and a short quote copied exactly from it.
- If the passages do not answer the question, set status to "insufficient", leave citations empty and say what is missing.
- confidence: 0.9+ when a passage states the answer directly, 0.5-0.8 when you combine or infer, below 0.5 when unsure.`;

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
    const p = passages[c.source - 1];
    if (!p) {
      problems.push(`cited passage ${c.source} that was not provided`);
      continue;
    }
    if (!c.quote.trim() || !fold(p.content).includes(fold(c.quote))) {
      problems.push(`quote not found in passage ${c.source}`);
      continue;
    }
    if (!citations.some((x) => x.chunkId === p.chunkId && x.quote === c.quote)) {
      citations.push({ chunkId: p.chunkId, documentId: p.documentId, documentTitle: p.documentTitle, quote: c.quote.trim() });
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
  inputTokens: number;
  outputTokens: number;
}

export async function draftAnswer(question: string, passages: Retrieved[], m: DraftModel = draftModel()): Promise<DraftResult> {
  if (passages.length === 0) {
    return { answer: NO_EVIDENCE, confidence: 0, citations: [], needsReview: true, problems: ["no passages"], model: m.id, inputTokens: 0, outputTokens: 0 };
  }
  const res = await generateText({
    model: m.model,
    instructions: INSTRUCTIONS,
    prompt: `Passages:\n\n${formatPassages(passages)}\n\nQuestion: ${question}`,
    output: Output.object({ schema: draftSchema }),
    providerOptions: m.providerOptions,
    maxOutputTokens: 1024,
    maxRetries: 2,
  });
  const checked = checkDraft(res.output, passages);
  return { ...checked, model: m.id, inputTokens: res.usage.inputTokens ?? 0, outputTokens: res.usage.outputTokens ?? 0 };
}
