import { localDay } from "../daily-notes/today-model";
import type { NoteActivity } from "./note-timeline";

export type FocusPeriod = "day" | "week" | "month" | "year";

export function focusRange(anchor: Date, period: FocusPeriod, offset = 0): { start: Date; end: Date } {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  if (period === "year") start.setMonth(0, 1);
  if (period === "month") start.setDate(1);
  if (period === "week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const step = (date: Date, amount: number) => {
    if (period === "year") date.setFullYear(date.getFullYear() + amount);
    else if (period === "month") date.setMonth(date.getMonth() + amount);
    else date.setDate(date.getDate() + amount * (period === "week" ? 7 : 1));
  };
  step(start, offset);
  const end = new Date(start);
  step(end, 1);
  return { start, end };
}

function activityName(text: string): string {
  const first = text.split(/\r?\n/).find(line => line.trim()) ?? "";
  return first.replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
    (_, path: string, alias?: string) => alias || path.split("/").pop()?.replace(/\.md$/i, "") || path)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim().replace(/\s+/g, " ");
}

export interface FocusInterval {
  day: string;
  key: string;
  milliseconds: number;
  entry: NoteActivity;
}

export function focusChartBuckets(intervals: readonly FocusInterval[], start: Date, end: Date, period: FocusPeriod) {
  const monthly = period === "year";
  const buckets = new Map<string, { date: Date; segments: Map<string, number>; total: number }>();
  for (const date = new Date(start); date < end;) {
    const key = localDay(date).slice(0, monthly ? 7 : 10);
    buckets.set(key, { date: new Date(date), segments: new Map(), total: 0 });
    if (monthly) date.setMonth(date.getMonth() + 1);
    else date.setDate(date.getDate() + 1);
  }
  for (const interval of intervals) {
    const bucket = buckets.get(interval.day.slice(0, monthly ? 7 : 10));
    if (!bucket) continue;
    bucket.total += interval.milliseconds;
    bucket.segments.set(interval.key, (bucket.segments.get(interval.key) ?? 0) + interval.milliseconds);
  }
  return [...buckets.values()];
}

export function rankFocusActivities(entries: readonly NoteActivity[], start: Date, end: Date, now: Date) {
  const days = new Map<string, Map<number, { label: string; entry: NoteActivity }>>();
  for (const entry of entries) {
    if (entry.kind !== "Logged" || !entry.sourceRow || entry.allDay || !Number.isFinite(entry.time)
      || entry.time < start.getTime() || entry.time >= end.getTime() || entry.time > now.getTime()) continue;
    const label = activityName(entry.detail ?? entry.display ?? "");
    if (!label) continue;
    const day = localDay(new Date(entry.time));
    const times = days.get(day) ?? new Map();
    // The last saved row at a shared start time wins, so its interval is counted once.
    times.set(entry.time, { label, entry });
    days.set(day, times);
  }

  const totals = new Map<string, { key: string; label: string; milliseconds: number }>();
  const intervals: FocusInterval[] = [];
  let ongoing: { label: string; milliseconds: number } | undefined;
  const today = localDay(now);
  for (const [day, times] of days) {
    const activities = [...times].sort(([a], [b]) => a - b);
    for (const [index, [time, { label, entry }]] of activities.entries()) {
      const next = activities[index + 1]?.[0];
      const explicitEnd = entry.endTime !== undefined && entry.endTime > time ? entry.endTime : undefined;
      const isOngoing = next === undefined && explicitEnd === undefined && day === today;
      const nextDay = new Date(time);
      nextDay.setHours(24, 0, 0, 0);
      const stop = Math.min(next ?? Infinity, explicitEnd ?? Infinity, nextDay.getTime(), end.getTime(), now.getTime());
      const duration = next !== undefined || explicitEnd !== undefined || isOngoing ? Math.max(0, stop - time) : 0;
      if (isOngoing) ongoing = { label, milliseconds: duration };
      if (!duration) continue;
      const key = label.toLocaleLowerCase();
      intervals.push({ day, key, milliseconds: duration, entry });
      const total = totals.get(key) ?? { key, label, milliseconds: 0 };
      total.milliseconds += duration;
      totals.set(key, total);
    }
  }
  const ranking = [...totals.values()].sort((a, b) => b.milliseconds - a.milliseconds || a.label.localeCompare(b.label));
  return { ranking, intervals, ongoing, total: ranking.reduce((sum, item) => sum + item.milliseconds, 0) };
}

export interface FocusColorGroup {
  key: string;
  label: string;
  milliseconds: number;
  count: number;
  color: string;
}

export function groupFocusByColor(
  ranking: readonly { key: string; label: string; milliseconds: number }[],
  intervals: readonly FocusInterval[],
  resolveColor: (key: string) => string
): { ranking: FocusColorGroup[]; intervals: FocusInterval[] } {
  const groups = new Map<string, FocusColorGroup>();
  const intervalKeys = new Map<string, string>();
  for (const item of ranking) {
    const color = resolveColor(item.key);
    const key = `color:${color}`;
    intervalKeys.set(item.key, key);
    const group = groups.get(key) ?? { key, label: "", milliseconds: 0, count: 0, color };
    group.label = group.label ? `${group.label}, ${item.label}` : item.label;
    group.milliseconds += item.milliseconds;
    group.count++;
    groups.set(key, group);
  }
  const groupedRanking = [...groups.values()].sort((a, b) => b.milliseconds - a.milliseconds || a.label.localeCompare(b.label));
  const groupedIntervals = intervals.map(interval => ({
    ...interval,
    key: intervalKeys.get(interval.key) ?? `color:${resolveColor(interval.key)}`
  }));
  return { ranking: groupedRanking, intervals: groupedIntervals };
}
