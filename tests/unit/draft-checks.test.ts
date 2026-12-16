import { describe, expect, it } from "vitest";
import { checkDraft, type RawDraft } from "@/server/answers/draft";
import type { Retrieved } from "@/server/kb/retrieve";

const passages: Retrieved[] = [
  { chunkId: "c1", documentId: "d1", documentTitle: "Encryption Policy", heading: "At rest", content: "Customer data at rest is encrypted with AES-256 using AWS KMS keys.", score: 1 },
  { chunkId: "c2", documentId: "d2", documentTitle: "Access Control", heading: "MFA", content: "Multi-factor authentication is required for all workforce accounts.", score: 0.8 },
];
const base: RawDraft = { status: "answered", answer: "Yes. We encrypt customer data at rest with AES-256.", confidence: 0.92, citations: [{ source: 1, quote: "encrypted with AES-256" }] };

describe("checkDraft", () => {
  it("accepts a cited answer with an exact quote", () => {
    const c = checkDraft(base, passages);
    expect(c.needsReview).toBe(false);
    expect(c.citations).toEqual([{ chunkId: "c1", documentId: "d1", documentTitle: "Encryption Policy", quote: "encrypted with AES-256" }]);
  });

  it("matches quotes across case, curly quotes and spacing", () => {
    const c = checkDraft({ ...base, citations: [{ source: 2, quote: "Multi-factor   AUTHENTICATION is required" }] }, passages);
    expect(c.citations).toHaveLength(1);
  });

  it("rejects an invented quote and sends the answer to review with low confidence", () => {
    const c = checkDraft({ ...base, citations: [{ source: 1, quote: "encrypted with AES-512" }] }, passages);
    expect(c.needsReview).toBe(true);
    expect(c.confidence).toBeLessThanOrEqual(0.3);
    expect(c.problems).toContain('quote not found in any passage: "encrypted with AES-512"');
  });

  it("rejects a quote that is in no provided passage, whatever number it cites", () => {
    const c = checkDraft({ ...base, citations: [{ source: 7, quote: "anything" }] }, passages);
    expect(c.problems).toContain('quote not found in any passage: "anything"');
    expect(c.needsReview).toBe(true);
  });

  it("ignores sentence-end punctuation the model added to a quote", () => {
    const c = checkDraft({ ...base, citations: [{ source: 1, quote: "Customer data at rest is encrypted with AES-256 using AWS KMS keys," }] }, passages);
    expect(c.problems).toEqual([]);
  });

  it("re-attributes a verbatim quote cited with the wrong passage number", () => {
    const c = checkDraft({ ...base, citations: [{ source: 1, quote: "required for all workforce accounts" }] }, passages);
    expect(c.problems).toEqual([]);
    expect(c.citations[0]).toMatchObject({ chunkId: "c2", documentTitle: "Access Control" });
  });

  it("sends low-confidence answers to review even when cited", () => {
    expect(checkDraft({ ...base, confidence: 0.6 }, passages).needsReview).toBe(true);
  });

  it("turns 'insufficient' into a review item with no citations", () => {
    const c = checkDraft({ status: "insufficient", answer: "", confidence: 0.4, citations: [] }, passages);
    expect(c).toMatchObject({ confidence: 0, citations: [], needsReview: true });
    expect(c.answer).toMatch(/Not covered/);
  });

  it("flags answers over the word limit and replaces em dashes", () => {
    const long = checkDraft({ ...base, answer: `Yes ${"very ".repeat(130)}` }, passages);
    expect(long.problems.some((p) => p.includes("words"))).toBe(true);
    const dash = checkDraft({ ...base, answer: `Yes${String.fromCharCode(0x2014)}we do.` }, passages);
    expect(dash.answer).toBe("Yes, we do.");
    expect(dash.needsReview).toBe(true);
  });
});
