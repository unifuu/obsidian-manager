export type ScheduleLane = "games" | "books" | "anime" | "movies";

export interface SchedulePeriod {
  start: string;
  target?: string;
}

export interface ScheduleItem {
  path: string;
  title: string;
  lane: ScheduleLane;
  cover?: string;
  banner?: string;
  progress?: { current: number; total: number; label: string };
  periods: Array<SchedulePeriod & { historical: boolean }>;
}

export interface ScheduleSpan {
  item: ScheduleItem;
  period: ScheduleItem["periods"][number];
  firstDay: number;
  lastDay: number;
  row: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export const DAYS_PER_WEEK = 7;
const MILLISECONDS_PER_DAY = 86_400_000;

export function shiftScheduleDate(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function scheduleWeekStart(value: string): string {
  const weekday = new Date(`${value}T00:00:00Z`).getUTCDay();
  return shiftScheduleDate(value, -weekday);
}

export function scheduleDayOffset(start: string, date: string): number {
  return (Date.parse(date) - Date.parse(start)) / MILLISECONDS_PER_DAY;
}

export function scheduleSpans(items: ScheduleItem[], start: string, days: number): Map<ScheduleLane, ScheduleSpan[]> {
  const lanes = new Map<ScheduleLane, ScheduleSpan[]>();
  for (const item of items) {
    for (const period of item.periods) {
      const first = scheduleDayOffset(start, period.start);
      const last = Math.max(first, scheduleDayOffset(start, period.target ?? period.start));
      if (first >= days || last < 0) continue;
      const spans = lanes.get(item.lane) ?? [];
      if (!lanes.has(item.lane)) lanes.set(item.lane, spans);
      spans.push({
        item, period, firstDay: Math.max(0, first), lastDay: Math.min(days - 1, last), row: 1,
        continuesBefore: first < 0, continuesAfter: last >= days
      });
    }
  }
  for (const spans of lanes.values()) {
    spans.sort((left, right) => left.firstDay - right.firstDay || right.lastDay - left.lastDay || left.item.title.localeCompare(right.item.title));
    const rowEnds: number[] = [];
    for (const span of spans) {
      const available = rowEnds.findIndex(end => end < span.firstDay);
      const row = available === -1 ? rowEnds.length : available;
      rowEnds[row] = span.lastDay;
      span.row = row + 1;
    }
  }
  return lanes;
}

type Frontmatter = Record<string, unknown>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function firstValue(value: unknown): unknown { return Array.isArray(value) ? value[0] : value; }

function rawDate(value: unknown): string | undefined {
  const raw = firstValue(value);
  if (typeof raw !== "string") return undefined;
  const wiki = raw.trim().match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
  const markdown = raw.trim().match(/^\[[^\]]*\]\(([^)]+)\)$/);
  return (wiki?.[1] ?? markdown?.[1] ?? raw).trim();
}

export function scheduleDate(value: unknown): string | undefined {
  const dateValue = rawDate(value);
  if (!dateValue || !DATE.test(dateValue)) return undefined;
  const [year, month, day] = dateValue.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? dateValue : undefined;
}

function writeScheduleDate(previous: unknown, value: string): string | string[] {
  const raw = firstValue(previous);
  const linked = typeof raw === "string" && /^\[\[[^\]]+\]\]$/.test(raw.trim());
  const formatted = linked ? `[[${value}]]` : value;
  return Array.isArray(previous) ? [formatted] : formatted;
}

function scheduleHistory(value: unknown): SchedulePeriod[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") {
      const [start, target] = entry.split("/");
      const validStart = scheduleDate(start);
      const validTarget = scheduleDate(target);
      return validStart ? [{ start: validStart, ...(validTarget ? { target: validTarget } : {}) }] : [];
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const record = entry as Record<string, unknown>;
    const start = scheduleDate(record.start);
    const target = scheduleDate(record.target ?? record.end);
    return start ? [{ start, ...(target ? { target } : {}) }] : [];
  });
}

function typeText(properties: Frontmatter): string {
  return Array.isArray(properties.type) ? properties.type.join(" ").toLocaleLowerCase() : String(properties.type ?? "").toLocaleLowerCase();
}

function textValue(value: unknown): string | undefined {
  const text = firstValue(value);
  return typeof text === "string" && text.trim() ? text.trim() : undefined;
}

export function scheduleLane(properties: Frontmatter): ScheduleLane | undefined {
  const type = typeText(properties);
  if (type.includes("🎮") || type.includes("game")) return "games";
  if (type.includes("📚") || type.includes("book")) return "books";
  if (type.includes("📺") || type.includes("anime")) return "anime";
  if (type.includes("🎬") || type.includes("movie")) return "movies";
  return undefined;
}

function numberValue(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

export function scheduleProgress(properties: Frontmatter): ScheduleItem["progress"] {
  const current = numberValue(properties.progress);
  const chapters = numberValue(properties.chapters);
  const episodes = numberValue(properties.episodes);
  const total = chapters ?? episodes;
  if (current === undefined || total === undefined || total <= 0) return undefined;
  return { current: Math.min(current, total), total, label: chapters !== undefined ? "chapters" : "episodes" };
}

export function readSchedulePlan(properties: Frontmatter): { start?: string; target?: string } {
  return {
    start: scheduleDate(properties.start ?? properties.schedule_start),
    target: scheduleDate(properties.target ?? properties.schedule_end)
  };
}

export function toScheduleItem(path: string, basename: string, properties: Frontmatter): ScheduleItem | undefined {
  const { start, target } = readSchedulePlan(properties);
  const history = scheduleHistory(properties.history ?? properties.schedule_history);
  const lane = scheduleLane(properties);
  if (!lane || (!start && !history.length)) return undefined;
  return {
    path,
    title: typeof properties.title === "string" && properties.title.trim() ? properties.title.trim() : basename,
    lane,
    cover: textValue(properties.cover),
    progress: scheduleProgress(properties),
    periods: [
      ...history.map(period => ({ ...period, historical: true })),
      ...(start ? [{ start, ...(target ? { target } : {}), historical: false }] : [])
    ]
  };
}

function validatePeriod(start: string, target?: string): void {
  const validStart = scheduleDate(start);
  const validTarget = target ? scheduleDate(target) : undefined;
  if (!validStart) throw new Error("Choose a valid start date.");
  if (target && !validTarget) throw new Error("Choose a valid target date.");
  if (validTarget && validTarget < validStart) throw new Error("The target date must not be before the start date.");
}

export function updateSchedulePeriod(properties: Frontmatter, start: string, target?: string): void {
  validatePeriod(start, target);
  properties.start = writeScheduleDate(properties.start ?? properties.schedule_start, start);
  if (target) properties.target = writeScheduleDate(properties.target ?? properties.schedule_end ?? properties.start, target);
  else delete properties.target;
  delete properties.schedule_start;
  delete properties.schedule_end;
}

export function updateHistoricalPeriod(properties: Frontmatter, previous: SchedulePeriod, start: string, target?: string): void {
  const history = properties.history ?? properties.schedule_history;
  if (!Array.isArray(history)) throw new Error("This history entry no longer exists.");
  const matches = history.flatMap((entry, index) => {
    const [period] = scheduleHistory([entry]);
    return period && period.start === previous.start && period.target === previous.target ? [index] : [];
  });
  if (matches.length !== 1) throw new Error("The history entry changed or has duplicates. Check the note before editing.");
  const index = matches[0];
  const entry = history[index];
  validatePeriod(start, target);
  if (typeof entry === "string") {
    history[index] = target ? `${start}/${target}` : start;
  } else {
    const key = entry.target != null || !("end" in entry) ? "target" : "end";
    entry.start = writeScheduleDate(entry.start, start);
    if (target) entry[key] = writeScheduleDate(entry[key], target);
    else { delete entry.target; delete entry.end; }
  }
}

export function orderScheduleProperties(properties: Frontmatter): void {
  const start = properties.start ?? properties.schedule_start ?? null;
  const target = properties.target ?? properties.schedule_end ?? null;
  const history = properties.history ?? properties.schedule_history ?? [];
  if (properties.start == null) delete properties.schedule_start;
  if (properties.target == null) delete properties.schedule_end;
  if (properties.history == null) delete properties.schedule_history;

  const entries = Object.entries(properties).filter(([key]) => !["start", "target", "history"].includes(key));
  const status = entries.findIndex(([key]) => key === "status");
  const finished = entries.findIndex(([key]) => key === "finished");
  const tags = entries.findIndex(([key]) => key === "tags");
  const index = status >= 0 ? status + 1 : finished >= 0 ? finished : tags >= 0 ? tags : entries.length;
  entries.splice(index, 0, ["start", start], ["target", target]);
  entries.push(["history", history]);

  for (const key of Object.keys(properties)) delete properties[key];
  Object.assign(properties, Object.fromEntries(entries));
}

export function completePlannedPeriod(properties: Frontmatter, completedOn: string): void {
  const start = scheduleDate(properties.start);
  const completed = scheduleDate(completedOn);
  if (!start || !completed) return;
  const history = scheduleHistory(properties.history);
  if (!history.some(period => period.start === start && period.target === completed)) history.push({ start, target: completed });
  properties.history = history.map(period => period.target ? `${period.start}/${period.target}` : period.start);
  delete properties.start;
  delete properties.target;
}
