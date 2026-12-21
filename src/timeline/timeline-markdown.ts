import type { CalendarItem } from "./calendar-timeline";
import type { NoteActivity } from "./note-timeline";
import { wikiLinkContents } from "./related-note-matches";

const open = "<!-- manager:timeline -->";
const close = "<!-- /manager:timeline -->";
const calendarStart = "<!-- manager:schedule -->";
const calendarEnd = "<!-- /manager:schedule -->";
const relatedMarker = "<!-- manager:related -->";

function relatedSuffix(links: readonly string[] = []): string {
  if (!links.length) return "";
  if (links.some(link => !link.trim() || /[\[\]\r\n]|<!--/.test(link))) {
    throw new Error("A related note has an invalid wikilink.");
  }
  return " " + relatedMarker + " " + links.map(link => `[[${link}]]`).join(" ");
}

function splitRelatedLinks(text: string): { title: string; relatedNotes?: string[] } {
  const index = text.lastIndexOf(relatedMarker);
  if (index < 0) return { title: text };
  const tail = text.slice(index + relatedMarker.length).trim();
  const links = wikiLinkContents(tail);
  if (!links.length || !/^(?:\[\[[^\[\]\r\n]+\]\]\s*)+$/.test(tail)) return { title: text };
  return { title: text.slice(0, index).trimEnd(), relatedNotes: links };
}

function clock(time: number): string {
  const date = new Date(time);
  return [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
}

function literal(text: string): string {
  return text.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]<>|#!]/g, "\\$&");
}

function loggedDetail(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, match => `&lt;${match.slice(1, -1)}&gt;`)
    .replace(/\r\n?|\n/g, "<br>")
    .replace(/<!--/g, "&lt;<!--");
}

function restoreLoggedLineBreaks(text: string): string {
  const literalBreak = "\u0000manager-literal-break\u0000";
  return text.replace(/&lt;br\s*\/?\s*&gt;/gi, literalBreak)
    .replace(/<br\s*\/?>/gi, "\n")
    .replaceAll(literalBreak, "<br>");
}

export function timelineContent(source: string): string {
  const start = source.indexOf(open);
  const end = source.indexOf(close, start + open.length);
  if (start < 0 && end < 0 && !source.includes(close)) return "";
  if (start < 0 || end < 0) throw new Error("Incomplete timeline markers");
  return source.slice(start + open.length, end).trim();
}

export function activityMarker(item: NoteActivity): string {
  const suffix = item.detail ? ":" + encodeURIComponent(item.detail).replace(/-/g, "%2D") + ":" + (item.sequence ?? 0) : "";
  return "<!-- activity:" + item.time + ":" + item.kind + ":" + encodeURIComponent(item.path).replace(/-/g, "%2D") + suffix + " -->";
}

export function updateTimelineMarkdown(source: string, activity: NoteActivity[], schedule?: CalendarItem[], imported = ""): string {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  let body = timelineContent(source).replace(/\r\n/g, "\n");
  const append = (line: string) => { body += (body ? "\n" : "") + line; };
  const range = (text: string) => {
    const first = text.indexOf(calendarStart);
    const last = text.indexOf(calendarEnd);
    if ((first < 0) !== (last < 0) || last < first) throw new Error("Incomplete schedule markers");
    return first < 0 ? "" : text.slice(first, last + calendarEnd.length);
  };
  const archive = imported.replace(/\r\n/g, "\n");
  const importedCalendar = range(archive);
  for (const line of archive.replace(importedCalendar, "").split("\n").filter(Boolean)) {
    if (!body.split("\n").includes(line)) append(line);
  }
  for (const item of activity) {
    const id = activityMarker(item);
    const isTask = item.kind === "Checked" || item.kind === "Reopened";
    const target = literal(item.path.replace(/\.md$/i, ""));
    const description = item.kind === "Logged" && item.detail ? loggedDetail(item.detail)
      : isTask && item.detail ? item.detail.replace(/[\r\n]/g, " ").replace(/<!--/g, "&lt;<!--")
        : item.detail ? target + " · " + literal(item.detail) : target;
    if (!body.includes(id)) append("- " + clock(item.time) + " · " + (item.kind === "Logged" && !item.path ? "" : item.kind + " · ") + description + relatedSuffix(item.relatedNotes) + " " + id);
  }
  const oldCalendar = range(body);
  if (schedule !== undefined) {
    const rows = [...schedule].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start)
      .map(e => "- " + (e.allDay ? "All day" : clock(e.start) + " to " + clock(e.end)) + " · " + literal(e.title) + " (" + literal(e.calendar) + ")");
    const block = rows.length ? [calendarStart, "**Apple Calendar**", "", ...rows, calendarEnd].join("\n") : oldCalendar || importedCalendar ? calendarStart + "\n" + calendarEnd : "";
    if (oldCalendar) body = body.replace(oldCalendar, () => block);
    else if (block) append(block);
  } else if (!oldCalendar && importedCalendar) append(importedCalendar);
  if (!body.trim() && !source.includes(open)) return source;
  const block = [open, body.trim(), close].join("\n").replace(/\n/g, eol);
  const original = source;
  const oldStart = source.indexOf(open);
  if (oldStart >= 0) source = source.slice(0, oldStart) + source.slice(source.indexOf(close, oldStart) + close.length);
  let legacy: { start: number; end: number } | undefined;
  let target: { start: number; end: number } | undefined;
  // Reuse an existing Timeline heading without moving hand-written entries.
  let offset = 0;
  let fence = "";
  let frontmatter = /^---[ \t]*\r?\n/.test(source);
  for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const start = offset;
    offset += line.length;
    if (frontmatter) {
      if (start && /^(?:---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      continue;
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      continue;
    }
    if (!fence && /^##[ \t]+⏳[ \t]*Timelines?[ \t]*#*\s*$/i.test(line)) target ??= { start, end: offset };
    if (!fence && /^##[ \t]+Timeline[ \t]*#*\s*$/i.test(line)) legacy ??= { start, end: offset };
  }
  const destination = target ?? legacy;
  if (destination) {
    const heading = source.slice(destination.start, destination.end);
    const name = target ? heading : heading.replace(/Timeline/i, "⏳ Timelines");
    if (oldStart >= destination.end && !source.slice(destination.end, oldStart).trim()) {
      return original.slice(0, destination.start) + name + original.slice(destination.end, oldStart) + block
        + original.slice(original.indexOf(close, oldStart) + close.length);
    }
    return source.slice(0, destination.start) + name + (name.endsWith("\n") ? "" : eol) + eol + block + eol + eol + source.slice(destination.end);
  }
  return source + (source && !source.endsWith(eol) ? eol : "") + (source ? eol : "") + "## ⏳ Timelines" + eol + eol + block + eol;
}

/** Parse the editable visible text; the marker supplies source identity only. */
export function parseTimelineRows(body: string, day: string): NoteActivity[] {
  const result: NoteActivity[] = [];
  let schedule = false;
  for (const line of body.split(/\r?\n/)) {
    if (line.trim() === calendarStart) schedule = true;
    if (line.trim() === calendarEnd) schedule = false;
    const row = line.match(/^\s*[-*+]\s+(All day|\d{2}:\d{2})(?: to (\d{2}:\d{2}))?\s*·\s*(.*?)\s*$/);
    if (!row) continue;
    const marker = row[3].match(/\s*<!-- activity:(\d+):([^:]+):([^: ]*)(?::([^: ]+):(\d+))? -->\s*$/);
    const text = row[3].replace(/\s*<!-- activity:.*? -->\s*$/, "");
    const { title: visible, relatedNotes } = schedule ? { title: text } : splitRelatedLinks(text);
    const label = marker?.[2] === "Logged" && !marker[3] ? null : visible.match(/^(Created|Updated|Renamed|Checked|Completed|Reopened|Logged)\s*·\s*(.*)$/);
    const kind = label ? (label[1] === "Completed" ? "Checked" : label[1] as NoteActivity["kind"]) : "Logged";
    let path = "", originalDetail: string | undefined;
    try { if (marker) { path = decodeURIComponent(marker[3]); if (marker[4]) originalDetail = decodeURIComponent(marker[4]); } } catch { /* Invalid marker is treated as a manual row. */ }
    const time = new Date(day + "T" + (row[1] === "All day" ? "00:00" : row[1]) + ":00").getTime();
    if (!Number.isFinite(time)) continue;
    const display = kind === "Logged" ? restoreLoggedLineBreaks(label?.[2] ?? visible) : label?.[2] ?? visible;
    const endTime = row[2] ? new Date(day + "T" + row[2] + ":00").getTime() : undefined;
    result.push({ time, ...(endTime !== undefined && Number.isFinite(endTime) ? { endTime } : {}), path, kind,
      detail: display, display: row[2] ? display + " · " + row[1] + " to " + row[2] : display,
      ...(relatedNotes ? { relatedNotes } : {}), originalDetail, sourceRow: schedule || row[1] === "All day" ? undefined : line, allDay: row[1] === "All day", label: label?.[1] === "Completed" ? "Checked" : label?.[1] ?? "" });
  }
  return result;
}

/** Replace exactly one unchanged row, retaining its activity identity and surrounding Markdown. */
export function editTimelineRow(body: string, item: NoteActivity, title: string, timing: { time: number }, relatedNotes = item.relatedNotes): string {
  title = title.trim();
  if (!title || !item.sourceRow || (item.kind !== "Logged" && /[\r\n]/.test(title))) throw new Error("Enter an activity title.");
  const lines = body.split(/(\r?\n)/);
  const matches = lines.map((line, index) => line === item.sourceRow ? index : -1).filter(index => index >= 0);
  if (matches.length !== 1) throw new Error("Entry changed or is ambiguous. Refresh and try again.");
  const original = item.sourceRow;
  const prefix = original.match(/^\s*[-*+]\s+/)?.[0] ?? "- ";
  const marker = original.match(/\s*<!-- activity:.*? -->\s*$/)?.[0] ?? "";
  const label = item.label ? item.label + " · " : "";
  const description = item.kind === "Logged" ? loggedDetail(title) : title.replace(/<!--/g, "&lt;<!--");
  lines[matches[0]] = prefix + clock(timing.time) + " · " + label + description + relatedSuffix(relatedNotes) + marker;
  return lines.join("");
}

/** Remove exactly one unchanged editable row without touching surrounding Markdown. */
export function deleteTimelineRow(body: string, item: NoteActivity): string {
  if (!item.sourceRow) throw new Error("This timeline entry cannot be deleted.");
  const lines = body.split(/(\r?\n)/);
  const matches = lines.map((line, index) => line === item.sourceRow ? index : -1).filter(index => index >= 0);
  if (matches.length !== 1) throw new Error("Entry changed or is ambiguous. Refresh and try again.");
  const index = matches[0];
  lines.splice(index, /\r?\n/.test(lines[index + 1] ?? "") ? 2 : 1);
  return lines.join("");
}
