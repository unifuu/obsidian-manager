export type Chapter = { number: number; title: string };

type TableOfContentsEntry = { label?: unknown; title?: unknown };

export function chaptersFromTableOfContents(value: unknown): Chapter[] {
  if (!Array.isArray(value)) return [];
  const chapters = new Map<number, Chapter>();
  for (const entry of value as TableOfContentsEntry[]) {
    const heading = typeof entry?.label === "string" ? entry.label : entry?.title;
    if (typeof heading !== "string") continue;
    const match = heading.trim().match(/^(?:chapter\s+)?(\d+)(?:\s*[.:)\-]|\s+)\s*(.+)$/i);
    if (!match?.[2]) continue;
    const number = Number(match[1]);
    if (Number.isSafeInteger(number) && number > 0) chapters.set(number, { number, title: match[2].trim() });
  }
  return [...chapters.values()].sort((left, right) => left.number - right.number);
}

export function syncChapterChecklist(content: string, chapters: Chapter[]): string {
  const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => /^##\s+Chapters\s*$/i.test(line));
  const entries = chapters.map((chapter) => `- [ ] ${chapter.number}. ${chapter.title}`);
  if (headingIndex < 0) return `${content.replace(/\s*$/, "")}${lineEnding}${lineEnding}## Chapters${lineEnding}${lineEnding}${entries.join(lineEnding)}${lineEnding}`;

  const endIndex = lines.findIndex((line, index) => index > headingIndex && /^#{1,2}\s/.test(line));
  const chapterEnd = endIndex < 0 ? lines.length : endIndex;
  const existing = new Map<number, { done: boolean; lineIndex: number }>();
  for (let index = headingIndex + 1; index < chapterEnd; index++) {
    const match = lines[index].match(/^\s*[-*+]\s+\[([ xX])\]\s+(\d+)\s*(?:[.)]|:|-)\s*(.*?)\s*$/);
    if (match?.[3]) existing.set(Number(match[2]), { done: match[1].toLowerCase() === "x", lineIndex: index });
  }
  for (const chapter of chapters) {
    const item = existing.get(chapter.number);
    if (item) lines[item.lineIndex] = `- [${item.done ? "x" : " "}] ${chapter.number}. ${chapter.title}`;
  }
  const missing = chapters.filter((chapter) => !existing.has(chapter.number));
  if (missing.length) lines.splice(chapterEnd, 0, ...missing.map((chapter) => `- [ ] ${chapter.number}. ${chapter.title}`));
  return lines.join(lineEnding);
}
