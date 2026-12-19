export type TodaySection = "tasks" | "trackers" | "gratitude" | "confessions";

export interface NoteSection {
  kind: TodaySection;
  heading: string;
  start: number;
  end: number;
  body: string;
}

export const SECTION_TITLES: Record<TodaySection, string> = {
  tasks: "📋 Tasks", trackers: "Trackers", gratitude: "💟 Gratitude", confessions: "✝️ Confessions"
};

export function localDay(now: Date): string {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

export function isoWeek(now: Date): number {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - start.getTime()) / 86400000 + 1) / 7);
}

export function findSections(source: string, bodyStart: number): NoteSection[] {
  const headings: { start: number; end: number; level: number; title: string; kind?: TodaySection }[] = [];
  let offset = bodyStart;
  let fence: string | undefined;
  for (const line of source.slice(bodyStart).match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
    } else if (!fence) {
      const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/);
      if (heading) {
        const label = heading[2].replace(/[^a-zA-Z ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
        const kind = /^(tasks?|task area)$/.test(label) ? "tasks" : /^trackers?$/.test(label) ? "trackers" : /^gratitude$/.test(label) ? "gratitude" : /^confessions?$/.test(label) ? "confessions" : undefined;
        headings.push({ start: offset, end: offset + line.length, level: heading[1].length, title: heading[2].replace(/[ \t]+#+[ \t]*$/, "").trim(), kind });
      }
    }
    offset += line.length;
  }
  return headings.flatMap((heading, index) => {
    if (!heading.kind) return [];
    const end = headings.slice(index + 1).find(next => next.level <= heading.level)?.start ?? source.length;
    return [{ kind: heading.kind, heading: heading.title, start: heading.end, end, body: source.slice(heading.end, end) }];
  });
}

export function appendEntry(source: string, bodyStart: number, kind: TodaySection, entry: string): string {
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const section = findSections(source, bodyStart).find(item => item.kind === kind);
  const insertion = section?.end ?? source.length;
  const before = source.slice(0, insertion);
  const after = source.slice(insertion);
  const gap = before.endsWith(newline + newline) || !before ? "" : before.endsWith(newline) ? newline : newline + newline;
  const heading = section ? "" : "## " + SECTION_TITLES[kind] + newline + newline;
  return before + gap + heading + entry + newline + (after ? newline : "") + after;
}

export function appendPlannerTasks(source: string, bodyStart: number, tasks: string[]): string {
  if (!tasks.length) return source;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const section = findSections(source, bodyStart).find(item => item.kind === "tasks");
  const rows = tasks.join(newline) + newline;
  if (!section) {
    const separator = source && !source.endsWith("\n") ? newline : "";
    return source + separator + "## " + SECTION_TITLES.tasks + newline + rows;
  }
  // Insert before existing blank separator lines, keeping the checklist contiguous.
  const insertion = section.start + (section.body.match(/[\s\S]*[^\s][ \t]*(?:\r?\n)?/)?.[0].length ?? 0);
  const before = source.slice(0, insertion);
  return before + (before.endsWith("\n") ? "" : newline) + rows + source.slice(insertion);
}

export function taskLines(body: string, offset: number) {
  const tasks: { status: string; statusOffset: number; text: string; textOffset: number }[] = [];
  let fence = "";
  for (const line of body.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
    } else if (!fence) {
      const match = line.match(/^(\s*(?:[-+*]|\d+[.)])\s+\[)([^\]\r\n])(\](?:[ \t]+|(?=\r?$)))([^\r\n]*?)[ \t]*(?:\r?\n)?$/);
      if (match) tasks.push({ status: match[2], statusOffset: offset + match[1].length,
        text: match[4], textOffset: offset + match[1].length + match[2].length + match[3].length });
    }
    offset += line.length;
  }
  return tasks;
}
