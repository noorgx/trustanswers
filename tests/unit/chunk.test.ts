import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "@/server/kb/chunk";

describe("chunkMarkdown", () => {
  it("keeps the heading path with each passage", () => {
    const p = chunkMarkdown("# Access\nIntro.\n\n## MFA\nAll staff use MFA.\n\n## Reviews\nQuarterly reviews.");
    expect(p.map((x) => x.heading)).toEqual(["Access", "Access > MFA", "Access > Reviews"]);
    expect(p[1].content).toBe("All staff use MFA.");
  });

  it("splits long sections at paragraph breaks and numbers passages in order", () => {
    const para = "word ".repeat(150).trim();
    const p = chunkMarkdown(`## Long\n${[para, para, para].join("\n\n")}`);
    expect(p.length).toBe(3);
    expect(p.map((x) => x.ord)).toEqual([0, 1, 2]);
    expect(p.every((x) => x.content.length <= 1200)).toBe(true);
  });

  it("drops empty sections", () => {
    expect(chunkMarkdown("# Title\n\n## Empty\n\n## Real\nText.")).toHaveLength(1);
  });
});
