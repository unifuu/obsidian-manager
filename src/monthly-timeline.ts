import type { CalendarItem } from "./calendar-timeline";
import type { NoteActivity } from "./note-timeline";
import { timelineContent, updateTimelineMarkdown } from "./timeline-markdown";

const startMarker = "<!-- manager:timeline -->";
const endMarker = "<!-- /manager:timeline -->";

export function monthlyDays(source: string): Map<string, { start: number; end: number }> {
  const days = new Map<string, { start: number; end: number }>();
  let current: { start: number; end: number } | undefined;
  let offset = 0, fence = "";
  let properties = /^---[ \t]*\r?\n/.test(source);
  for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const at = offset;
    offset += line.length;
    if (properties) {
      if (at && /^(---|\.\.\.)\s*$/.test(line)) properties = false;
      continue;
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      continue;
    }
    if (fence || !/^ {0,3}#{1,2}[ \t]+/.test(line)) continue;
    if (current) current.end = at;
    current = undefined;
    const match = line.match(/^ {0,3}##[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*#*\s*$/);
    if (match) {
      if (days.has(match[1])) throw new Error("Duplicate timeline date heading: " + match[1]);
      current = { start: offset, end: source.length };
      days.set(match[1], current);
    }
  }
  return days;
}

export function monthDayBody(source: string, day: string): string {
  const range = monthlyDays(source).get(day);
  return range ? source.slice(range.start, range.end) : "";
}

export function updateMonth(source: string, day: string, events: NoteActivity[], schedule?: CalendarItem[], imported = ""): string {
  const range = monthlyDays(source).get(day);
  const body = range ? source.slice(range.start, range.end) : "";
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  const original = timelineContent(body);
  const managed = body.includes(startMarker);
  const seed = managed ? [startMarker, original, endMarker].join(nl) : "";
  const generated = updateTimelineMarkdown(seed, events, schedule, imported);
  if (!generated) return source;
  const block = [startMarker, timelineContent(generated), endMarker].join(nl).replace(/\r?\n/g, nl);
  if (range) {
    const from = managed ? range.start + body.indexOf(startMarker) : range.end;
    const to = managed ? range.start + body.indexOf(endMarker, body.indexOf(startMarker)) + endMarker.length : from;
    return source.slice(0, from) + (managed ? "" : (source.slice(0, from).endsWith(nl) ? nl : nl + nl)) + block
      + (managed ? "" : nl + (to < source.length ? nl : "")) + source.slice(to);
  }
  const gap = !source || source.endsWith(nl + nl) ? "" : source.endsWith(nl) ? nl : nl + nl;
  return source + gap + "## " + day + nl + nl + block + nl;
}
