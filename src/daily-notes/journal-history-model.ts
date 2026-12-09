import { findSections } from "./today-model";

export interface StreamEntry { time: string; markdown: string; }
export interface JournalHistory {
  entries: StreamEntry[];
  clips: string[];
  tasks: { total: number; completed: number };
  trackers: { total: number; completed: number };
}

function outsideFences(source: string): string[] {
  let fence = "";
  return source.split(/\r?\n/).map(line => {
    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      return "";
    }
    return fence ? "" : line;
  });
}

function checklist(markdown: string): { total: number; completed: number } {
  const statuses = outsideFences(markdown).flatMap(line => {
    const match = line.match(/^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\](?:\s|$)/);
    return match ? [match[1]] : [];
  });
  return { total: statuses.length, completed: statuses.filter(status => status.toLowerCase() === "x").length };
}

export function analyzeJournal(body: string): JournalHistory {
  const lines = body.split(/\r?\n/);
  const visible = outsideFences(body);
  const entries: StreamEntry[] = [];
  const clips: string[] = [];
  let clipLevel = 0;
  let entry: { time: string; lines: string[]; indent: number } | undefined;
  const flush = () => {
    if (entry) entries.push({ time: entry.time, markdown: entry.lines.join("\n").trimEnd() });
    entry = undefined;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = visible[i];
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+)$/);
    if (heading) {
      if (clipLevel && heading[1].length <= clipLevel) clipLevel = 0;
      if (/^(clips?|links?|interesting information)$/i.test(heading[2].replace(/[^a-zA-Z ]/g, "").trim())) clipLevel = heading[1].length;
    }
    const timestamp = line.match(/^(\s*)(?:[-+*]\s+)?(?:\*\*)?\[?((?:[01]\d|2[0-3]):[0-5]\d)\]?(?:\*\*)?(?:[ \t]+|[ \t]*$|[ \t]*[-–:]\s+)(.*)$/);
    if (timestamp) {
      flush();
      entry = { time: timestamp[2], lines: [timestamp[3]], indent: timestamp[1].length };
    } else if (entry) {
      const indent = lines[i].match(/^\s*/)?.[0].length ?? 0;
      if (!lines[i].trim()) entry.lines.push("");
      else if (indent > entry.indent) entry.lines.push(lines[i].slice(Math.min(indent, entry.indent + 2)));
      else flush();
    }
    if (!line.trim() || heading) continue;
    if (clipLevel || /(?:https?:\/\/|(?:^|\s)#clips?\b)/i.test(line)) {
      clips.push(line.trim());
    }
  }
  flush();
  const sections = findSections(body, 0);
  const count = (kind: "tasks" | "trackers") => sections.filter(section => section.kind === kind).reduce((sum, section) => {
    const stats = checklist(section.body);
    return { total: sum.total + stats.total, completed: sum.completed + stats.completed };
  }, { total: 0, completed: 0 });
  return { entries: entries.sort((a, b) => b.time.localeCompare(a.time)), clips, tasks: count("tasks"), trackers: count("trackers") };
}
