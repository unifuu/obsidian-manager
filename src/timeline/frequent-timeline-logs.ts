import type { NoteActivity } from "./note-timeline";

export interface FrequentTimelineLog {
  title: string;
  count: number;
  lastUsed: number;
  relatedNotes?: readonly string[];
}

export function rankFrequentTimelineLogs(activities: readonly NoteActivity[], limit = 100): FrequentTimelineLog[] {
  const grouped = new Map<string, FrequentTimelineLog>();
  for (const activity of activities) {
    if (activity.kind !== "Logged" || !activity.detail?.trim()) continue;
    const title = activity.detail.trim();
    const key = title.replace(/\s+/g, " ").toLocaleLowerCase();
    const current = grouped.get(key);
    if (current) {
      current.count++;
      if (activity.time > current.lastUsed) {
        current.lastUsed = activity.time;
        current.title = title;
        current.relatedNotes = activity.relatedNotes;
      }
    } else {
      grouped.set(key, { title, count: 1, lastUsed: activity.time, relatedNotes: activity.relatedNotes });
    }
  }
  return [...grouped.values()]
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed || a.title.localeCompare(b.title))
    .slice(0, Math.max(0, limit));
}
