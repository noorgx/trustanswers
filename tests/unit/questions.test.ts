import { describe, expect, it } from "vitest";
import { normHash, normalize, parseQuestions } from "@/server/answers/service";
import { freePeriodStart, includedAnswers, planFromLookupKey } from "@/server/billing/plans";

describe("parseQuestions", () => {
  it("reads a CSV with question and section columns, quoted commas included", () => {
    const q = parseQuestions('section,question\nAccess,"Do you use MFA, and for whom?"\nCrypto,Is data encrypted at rest?\n');
    expect(q).toEqual([
      { section: "Access", text: "Do you use MFA, and for whom?" },
      { section: "Crypto", text: "Is data encrypted at rest?" },
    ]);
  });

  it("reads one question per line when there is no header", () => {
    expect(parseQuestions("Do you have SOC 2?\n\nDo you pentest?\r\n")).toEqual([
      { section: null, text: "Do you have SOC 2?" },
      { section: null, text: "Do you pentest?" },
    ]);
  });

  it("handles escaped quotes", () => {
    expect(parseQuestions('question\n"Is ""prod"" isolated?"')[0].text).toBe('Is "prod" isolated?');
  });
});

describe("normalize", () => {
  it("treats case, spacing and trailing punctuation as the same question", () => {
    expect(normalize("  Do you   use MFA? ")).toBe("do you use mfa");
    expect(normHash("Do you use MFA?")).toBe(normHash("do you use mfa"));
    expect(normHash("Do you use SSO?")).not.toBe(normHash("Do you use MFA?"));
  });
});

describe("plans", () => {
  it("scales the allowance with seats", () => {
    expect(includedAnswers("free", 1)).toBe(25);
    expect(includedAnswers("team", 4)).toBe(600);
    expect(includedAnswers("business", 0)).toBe(400);
  });

  it("maps Stripe lookup keys to plans", () => {
    expect(planFromLookupKey("business_seat")).toBe("business");
    expect(planFromLookupKey("ai_answer_overage")).toBeNull();
  });

  it("starts free periods on the first of the month in UTC", () => {
    expect(freePeriodStart(new Date("2026-12-16T23:30:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});
