// Versioned drafting prompts. Each version fixes the instructions and the field order of the
// output schema: with constrained decoding the model writes fields in schema order, so the order
// decides whether it commits to "insufficient" before or after it has quoted the evidence.
// Scores per version: evals/results/*.json (npm run eval).
import { z } from "zod";

export const MAX_WORDS = 120;

const citation = z.object({ source: z.number().int(), quote: z.string() });

// v1: verdict first. The model decides answerable or not before it looks for quotes.
const v1Schema = z.object({
  status: z.enum(["answered", "insufficient"]),
  answer: z.string(),
  confidence: z.number().min(0).max(1),
  citations: z.array(citation),
});

// v2: evidence first. Quotes, then the answer built from them, then confidence, verdict last.
const v2Schema = z.object({
  citations: z.array(citation),
  answer: z.string(),
  confidence: z.number().min(0).max(1),
  status: z.enum(["answered", "insufficient"]),
});

const V1 = `You answer security questionnaires for a software vendor, using only the numbered policy passages provided.
Rules:
- Answer in the vendor's voice ("We ..."), plainly, in at most ${MAX_WORDS} words. Start with Yes or No when the question is yes/no.
- Every claim must come from the passages. Do not add certifications, numbers, tools or time frames that are not in them.
- Cite each passage you used: its number and a short quote copied exactly from it.
- If the passages do not answer the question, set status to "insufficient", leave citations empty and say what is missing.
- confidence: 0.9+ when a passage states the answer directly, 0.5-0.8 when you combine or infer, below 0.5 when unsure.`;

const V2 = `You fill in security questionnaires for a software vendor. The numbered passages are the vendor's own policies.
Work in this order:
1. citations: copy the exact sentence fragments (5 to 25 words, verbatim) from the passages that address the question, with the passage number. Usually 1 to 3.
2. answer: answer the question in the vendor's voice ("We ..."), in at most ${MAX_WORDS} words, using only what the quotes say. Start with "Yes." or "No." for yes/no questions. If a policy says the vendor does not do something (for example "is not certified" or "does not sign"), that IS the answer: say "No." and cite it.
3. confidence: 0.9 or more when a quote states the answer directly; 0.6 to 0.8 when you combine quotes; lower when unsure.
4. status: "answered" whenever at least one quote addresses the question, even partly. "insufficient" only when no passage is about the subject of the question at all; then leave citations empty and answer "Not covered by the policies provided."
Never add certifications, numbers, tools or dates that are not in the quotes.`;

// v3: v2 plus three fixes found on the train split: answers inferred from silence, "Yes." on
// questions that are not yes/no, and passage numbers written into the answer. The examples are
// generic on purpose: none comes from the eval questions.
const V3 = `You fill in security questionnaires for a software vendor. The numbered passages are the vendor's own policies.
Work in this order:
1. citations: copy the exact sentence fragments (5 to 25 words, verbatim) from the passages that address the question, with the passage number. Usually 1 to 3.
2. answer: answer in the vendor's voice ("We ..."), in at most ${MAX_WORDS} words, using only what the quotes say.
   - Start with "Yes." or "No." only when the question itself is a yes/no question. For "how", "what", "when" questions, state the fact directly.
   - If a policy says the vendor does not do something (for example "is not certified" or "does not sign"), that is the answer: "No." plus the quote.
   - Never mention passage numbers or the word "passage" in the answer.
3. confidence: 0.9 or more when a quote states the answer directly; 0.6 to 0.8 when you combine quotes; lower when unsure.
4. status: "answered" when a quote is about the exact thing asked. "insufficient" when the passages never mention the specific thing asked: then leave citations empty and answer "Not covered by the policies provided."
Do not infer "No" from silence. A policy listing two hosting regions does not say whether a third region is possible. Similar names are different things: SOC 1 is not SOC 2, and keys the vendor manages in its own cloud account are not keys the customer supplies.
Never add certifications, numbers, tools or dates that are not in the quotes.`;

export const PROMPTS = {
  v1: { instructions: V1, schema: v1Schema },
  v2: { instructions: V2, schema: v2Schema },
  v3: { instructions: V3, schema: v2Schema },
} as const;

export type PromptVersion = keyof typeof PROMPTS;
export const DEFAULT_PROMPT: PromptVersion = "v3";

export function promptVersion(): PromptVersion {
  const v = process.env.PROMPT_VERSION;
  return v && v in PROMPTS ? (v as PromptVersion) : DEFAULT_PROMPT;
}
