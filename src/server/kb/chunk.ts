// Splits a policy document into passages: one per heading section, long sections cut at
// paragraph breaks near MAX_CHARS. The heading path stays with each passage for citations.
export interface Passage {
  ord: number;
  heading: string | null;
  content: string;
}

const MAX_CHARS = 1200;

export function chunkMarkdown(text: string): Passage[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sections: { heading: string | null; body: string[] }[] = [{ heading: null, body: [] }];
  const path: string[] = [];
  for (const line of lines) {
    const m = /^(#{1,4})\s+(.*)$/.exec(line);
    if (m) {
      const level = m[1].length;
      path.length = level - 1;
      path[level - 1] = m[2].trim();
      sections.push({ heading: path.filter(Boolean).join(" > "), body: [] });
    } else {
      sections.at(-1)!.body.push(line);
    }
  }

  const out: Passage[] = [];
  for (const s of sections) {
    const paragraphs = s.body.join("\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let current = "";
    for (const p of paragraphs) {
      if (current && current.length + p.length + 2 > MAX_CHARS) {
        out.push({ ord: out.length, heading: s.heading, content: current });
        current = "";
      }
      current = current ? `${current}\n\n${p}` : p;
    }
    if (current) out.push({ ord: out.length, heading: s.heading, content: current });
  }
  return out;
}
