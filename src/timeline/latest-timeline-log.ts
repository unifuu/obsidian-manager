import type { NoteActivity } from "./note-timeline";

export function latestTimelineLog(entries: readonly NoteActivity[], now = Date.now()): NoteActivity | undefined {
  let latest: NoteActivity | undefined;
  for (const entry of entries) {
    if (entry.kind !== "Logged" || !entry.sourceRow || entry.allDay || !entry.detail?.trim()
      || !Number.isFinite(entry.time) || entry.time > now) continue;
    if (!latest || entry.time >= latest.time) latest = entry;
  }
  return latest;
}
