export type Chapter = { number: number; title: string };
export type ChecklistItem = { done: boolean; number: number; title: string; lineIndex: number };

type TableOfContentsEntry = { label?: unknown; title?: unknown };

export function isChapterChecklistHeading(line: string): boolean {
  const match = line.match(/^##\s+(.+?)\s*$/);
  if (!match) return false;
  const title = match[1]
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/[^\p{L}\p{N}]+$/u, "");
  return title.toLocaleLowerCase() === "chapters";
}

export function parseProgressChecklist(content: string, section: "Chapters" | "Episodes"): ChecklistItem[] {
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => section === "Chapters"
    ? isChapterChecklistHeading(line)
    : /^##\s+Episodes\s*$/i.test(line));
  if (headingIndex < 0) return [];
  const endIndex = lines.findIndex((line, index) => index > headingIndex && /^#{1,2}\s/.test(line));
  const items: ChecklistItem[] = [];
  for (let index = headingIndex + 1; index < (endIndex < 0 ? lines.length : endIndex); index++) {
    const match = lines[index].match(/^\s*[-*+]\s+\[([ xX])\]\s+(\d+)\s*(?:[.)]|:|-)\s*(.*?)\s*$/);
    if (match?.[3]) items.push({ done: match[1].toLowerCase() === "x", number: Number(match[2]), title: match[3], lineIndex: index });
  }
  return items;
}

export function initialProgress(items: ChecklistItem[], rawProgress: unknown, total: number): number {
  const highestChecked = Math.max(0, ...items.filter((item) => item.done).map((item) => item.number));
  const stored = Number(rawProgress);
  const value = highestChecked > 0 ? highestChecked : Number.isFinite(stored) && stored >= 0 ? Math.round(stored) : 0;
  return Math.max(0, Math.min(total, value));
}

export function updateProgressChecklist(content: string, progress: number, section: "Chapters" | "Episodes"): string {
  const items = parseProgressChecklist(content, section);
  if (!items.length) return content;
  const lines = content.split(/\r?\n/);
  const completed = Math.max(0, Math.round(progress));
  items.forEach((item) => {
    lines[item.lineIndex] = lines[item.lineIndex].replace(/\[([ xX])\]/, item.number <= completed ? "[x]" : "[ ]");
  });
  return lines.join(content.includes("\r\n") ? "\r\n" : "\n");
}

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
  const headingIndex = lines.findIndex(isChapterChecklistHeading);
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
