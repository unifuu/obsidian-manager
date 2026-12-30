import { completePlannedPeriod } from "../schedule/schedule-model";
import { isMediaNote, type Frontmatter, type MediaKind } from "./matching";

export const MEDIA_ORDER: readonly MediaKind[] = ["game", "book", "anime", "movie"];

export type LibraryStatus = "playing" | "completed" | "on-hold" | "not-started";
export type LibrarySort = "type" | "title" | "recent" | "last-played" | "playtime" | "released" | "rating" | "progress" | "finished";
export interface LibraryItem {
  kind: MediaKind;
  path: string;
  title: string;
  aliases: string[];
  platforms: string[];
  categories?: string[];
  origins: string[];
  originFlags: { emoji: string; label: string }[];
  creators: string[];
  status: LibraryStatus;
  modifiedAt?: number;
  isDlc?: boolean;
  version?: string;
  playtime?: number;
  lastPlayed?: string;
  released?: string;
  finished?: string;
  rating?: string;
  ratingValue?: number;
  progress?: number;
  chapters?: number;
  episodes?: number;
  synced?: string;
}

export const STATUS_LABELS: Record<LibraryStatus, string> = {
  playing: "Playing", completed: "Completed", "on-hold": "On hold", "not-started": "Not started"
};

export function labelValues(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item) => {
    if (typeof item !== "string") return [];
    const wiki = item.trim().match(/^!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    const markdown = item.trim().match(/^!?\[([^\]]+)\]\(([^)]+)\)$/);
    return [(wiki ? wiki[2] || wiki[1].split("/").pop() || "" : markdown ? markdown[1] : item).trim()].filter(Boolean);
  });
}

// Origin notes normally include a flag in their filenames. Also support plain
// country names and codes without making any network requests.
let countryCodes: Map<string, string> | undefined;
function countryCode(label: string): string | undefined {
  if (!countryCodes) {
    countryCodes = new Map(Object.entries({
      "united states of america": "US", usa: "US", uk: "GB", "south korea": "KR",
      "russia": "RU", "taiwan": "TW", "hong kong": "HK",
      "united states": "US", "united kingdom": "GB", "japan": "JP", "france": "FR",
      "germany": "DE", "china": "CN", "canada": "CA", "singapore": "SG", "poland": "PL",
      "netherlands": "NL"
    }));
    if (typeof Intl.DisplayNames === "function") {
      const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
      for (let first = 65; first <= 90; first++) {
        for (let second = 65; second <= 90; second++) {
          const code = String.fromCharCode(first, second);
          const name = regions.of(code);
          if (name) {
            countryCodes.set(name.toLowerCase(), code);
            countryCodes.set(code.toLowerCase(), code);
          }
        }
      }
    }
  }
  return countryCodes.get(label.trim().toLowerCase());
}

export function originFlags(value: unknown): LibraryItem["originFlags"] {
  const flags = new Map<string, string>();
  for (const item of Array.isArray(value) ? value : [value]) {
    if (typeof item !== "string") continue;
    const label = labelValues(item)[0];
    if (!label) continue;
    const wiki = item.trim().match(/^!?\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
    const markdown = item.trim().match(/^!?\[[^\]]+\]\(([^)]+)\)$/);
    const target = (wiki?.[1] ?? markdown?.[1] ?? "").split("/").pop() ?? "";
    const explicit = (label + " " + target).match(/[\u{1F1E6}-\u{1F1FF}]{2}/u)?.[0];
    const code = explicit ? undefined : countryCode(label) ?? countryCode(target.replace(/\.md$/i, ""));
    const emoji = explicit ?? (code ? [...code].map((letter) => String.fromCodePoint(0x1F1A5 + letter.charCodeAt(0))).join("") : undefined);
    if (emoji && !flags.has(emoji)) flags.set(emoji, label);
  }
  return [...flags].map(([emoji, label]) => ({ emoji, label }));
}

export function numeric(value: unknown): number | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "number" && (typeof first !== "string" || !first.trim())) return undefined;
  const result = Number(first);
  return Number.isFinite(result) && result >= 0 ? result : undefined;
}

export function combinedPlaytime(properties: Frontmatter, kind: MediaKind): number | undefined {
  const values = (kind === "game" ? [numeric(properties.psn_playtime) ?? properties.playtime, properties.steam_playtime, properties.nintendo_playtime] : [properties.playtime])
    .map(numeric).filter((value): value is number => value !== undefined);
  return values.length ? Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100 : undefined;
}

function dateValue(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (first instanceof Date && Number.isFinite(first.getTime())) return first.toISOString().slice(0, 10);
  if (typeof first === "number" && Number.isInteger(first) && first >= 1000 && first <= 9999) return String(first);
  if (typeof first !== "string" || !/^\d{4}(?:-\d{2}-\d{2})?(?:T.*)?$/.test(first)) return undefined;
  return first.slice(0, 10);
}

function latestPlayDate(properties: Frontmatter, kind: MediaKind): string | undefined {
  const values = (kind === "game" ? [dateValue(properties.psn_last_played) ?? properties.last_played, properties.steam_last_played, properties.nintendo_last_played] : [properties.last_played])
    .map(dateValue).filter((value): value is string => !!value);
  return values.sort().pop();
}

function ratingInfo(value: unknown): { rating?: string; ratingValue?: number } {
  const number = numeric(value);
  if (number !== undefined) return { rating: String(number), ratingValue: number };
  const label = labelValues(value)[0];
  if (!label) return {};
  const stars = (label.match(/[⭐★]/gu) ?? []).length;
  const embedded = label.match(/(?:^|\s)(\d+(?:\.\d+)?)(?:\s|$|\/)/);
  return { rating: label, ratingValue: stars || (embedded ? Number(embedded[1]) : undefined) };
}

export function libraryStatus(properties: Frontmatter): LibraryStatus {
  // Keep the existing checkbox contract used by the Daily Note Planner and Progress Tracker.
  if (properties.status === true) return "completed";
  if (properties.status === false) return "playing";
  const status = labelValues(properties.status)[0]?.toLowerCase();
  if (status === "completed" || status === "finished" || status === "watched" || status === "read") return "completed";
  if (status === "playing" || status === "in progress" || status === "watching" || status === "reading") return "playing";
  if (status === "on hold" || status === "paused" || status === "suspended") return "on-hold";
  if (status === "wishlist" || status === "not started" || status === "backlog") return "not-started";
  if (dateValue(properties.finished)) return "completed";
  if ((numeric(properties.progress) ?? 0) > 0 || (combinedPlaytime(properties, "game") ?? 0) > 0 || dateValue(properties.started) || latestPlayDate(properties, "game")) return "on-hold";
  return "not-started";
}

export function toLibraryGame(path: string, basename: string, properties: Frontmatter): LibraryItem {
  return toLibraryMedia("game", path, basename, properties);
}

export function toLibraryMedia(kind: MediaKind, path: string, basename: string, properties: Frontmatter, modifiedAt?: number): LibraryItem {
  const chapters = numeric(properties.chapters);
  const episodes = numeric(properties.episodes);
  const progress = numeric(properties.progress);
  const isDlc = kind === "game" && properties.dlc === true;
  const version = properties.version;
  return {
    kind, path, title: labelValues(properties.title)[0] || basename,
    aliases: [...new Set([basename, ...labelValues(properties.aliases)])],
    platforms: kind === "game" ? [...new Set(labelValues(properties.platform))] : [],
    ...(kind !== "game" ? { categories: [...new Set(labelValues(properties.category))] } : {}),
    origins: [...new Set(labelValues(properties.origin))],
    originFlags: originFlags(properties.origin),
    creators: [...new Set(labelValues(properties[kind === "movie" ? "director" : kind === "book" ? "author" : "studio"]))],
    status: libraryStatus(properties),
    ...(Number.isFinite(modifiedAt) ? { modifiedAt } : {}),
    ...(isDlc ? { isDlc, version: typeof version === "number" && Number.isFinite(version) ? String(version) : labelValues(version)[0] } : {}),
    playtime: combinedPlaytime(properties, kind), lastPlayed: latestPlayDate(properties, kind),
    released: dateValue(properties.released), finished: dateValue(properties.finished), synced: (kind === "game" ? dateValue(properties.psn_synced) : undefined) ?? dateValue(properties.synced),
    progress: kind === "movie" || progress === undefined ? undefined : Math.floor(progress),
    chapters: kind === "movie" || kind === "anime" || chapters === undefined || chapters < 1 ? undefined : Math.floor(chapters),
    episodes: kind !== "anime" || episodes === undefined || episodes < 1 ? undefined : Math.floor(episodes),
    ...ratingInfo(properties.rating)
  };
}

export function progressPercent(game: LibraryItem): number | undefined {
  const total = game.kind === "anime" ? game.episodes : game.chapters;
  if (!total || game.progress === undefined) return undefined;
  return Math.min(100, Math.round(game.progress / total * 100));
}

function searchText(value: string): string {
  return value.replace(/[®™©]/g, "").normalize("NFKC").toLocaleLowerCase();
}

function compareOptionalNumber(a: number | undefined, b: number | undefined): number {
  if (a === undefined) return b === undefined ? 0 : 1;
  if (b === undefined) return -1;
  return b - a;
}

function compareOptionalDate(a: string | undefined, b: string | undefined): number {
  if (!a) return b ? 1 : 0;
  if (!b) return -1;
  return b.localeCompare(a);
}

export function filterLibrary(games: LibraryItem[], options: { query: string; status: LibraryStatus | "all"; platform: string; origin?: string; sort: LibrarySort; includeDlc?: boolean }): LibraryItem[] {
  const query = searchText(options.query.trim());
  return games.filter((game) => (options.status === "all" || game.status === options.status)
    && (options.includeDlc !== false || game.kind !== "game" || !game.isDlc)
    && (!options.platform || game.platforms.includes(options.platform))
    && (!options.origin || game.origins.includes(options.origin))
    && (!query || [game.title, ...game.aliases, ...game.platforms, ...game.origins, ...game.creators].some((text) => searchText(text).includes(query))))
    .sort((a, b) => {
      let result = 0;
      switch (options.sort) {
        case "type": result = MEDIA_ORDER.indexOf(a.kind) - MEDIA_ORDER.indexOf(b.kind); break;
        case "recent": result = compareOptionalNumber(a.modifiedAt, b.modifiedAt); break;
        case "playtime": result = compareOptionalNumber(a.playtime, b.playtime); break;
        case "last-played": result = compareOptionalDate(a.lastPlayed, b.lastPlayed); break;
        case "finished": result = compareOptionalDate(a.finished, b.finished); break;
        case "released": result = compareOptionalDate(a.released, b.released); break;
        case "rating": result = compareOptionalNumber(a.ratingValue, b.ratingValue); break;
        case "progress": result = compareOptionalNumber(progressPercent(a), progressPercent(b)); break;
      }
      return result || a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
    });
}

export function defaultLibrarySort(tab: MediaKind | "all", status: LibraryStatus | "all"): LibrarySort {
  return status === "completed" ? "finished" : tab === "all" ? "type" : "title";
}

function groupByLabels(items: LibraryItem[], labelsFor: (item: LibraryItem) => string[], labelFilter = "") {
  const groups = new Map<string | undefined, LibraryItem[]>();
  for (const item of items) {
    const labels = labelsFor(item);
    for (const label of labels.length ? labels : [undefined]) {
      if (labelFilter && label !== labelFilter) continue;
      const group = groups.get(label) ?? [];
      group.push(item);
      groups.set(label, group);
    }
  }
  return [...groups].sort(([left], [right]) => {
    if (left === undefined) return 1;
    if (right === undefined) return -1;
    return left.localeCompare(right);
  });
}

export function platformGroups(items: LibraryItem[], platformFilter: string): { platform: string | undefined; items: LibraryItem[] }[] {
  return groupByLabels(items, item => item.platforms, platformFilter).map(([platform, items]) => ({ platform, items }));
}

export function bookCategoryGroups(items: LibraryItem[]): { category: string | undefined; items: LibraryItem[] }[] {
  return groupByLabels(items, item => item.categories ?? []).map(([category, items]) => ({ category, items }));
}

// Keep dates newest first within each calendar month, without inventing a
// month for missing or year-only completion dates.
export function completionMonthGroups(items: LibraryItem[]): { month: string | undefined; items: LibraryItem[] }[] {
  const groups = new Map<string | undefined, LibraryItem[]>();
  const sorted = [...items].sort((a, b) => compareOptionalDate(a.finished, b.finished) || a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
  for (const item of sorted) {
    const month = item.finished?.match(/^\d{4}-(?:0[1-9]|1[0-2])(?=-|$)/)?.[0];
    const group = groups.get(month) ?? [];
    group.push(item);
    groups.set(month, group);
  }
  return [...groups].sort(([a], [b]) => compareOptionalDate(a, b)).map(([month, items]) => ({ month, items }));
}

export function librarySummary(games: LibraryItem[]) {
  const counts = { playing: 0, completed: 0, "on-hold": 0, "not-started": 0 };
  let hours = 0, tracked = 0;
  const platforms = new Map<string, number>();
  for (const game of games) {
    counts[game.status]++;
    if (game.playtime !== undefined) { hours += game.playtime; tracked++; }
    for (const platform of game.platforms) platforms.set(platform, (platforms.get(platform) ?? 0) + 1);
  }
  return { total: games.length, counts, hours, tracked, completion: games.length ? Math.round(counts.completed / games.length * 100) : 0,
    platforms: [...platforms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}

export function libraryStatisticsItems(items: LibraryItem[], kind: MediaKind | "all"): LibraryItem[] {
  return kind === "game" ? items.filter((item) => !item.isDlc) : items;
}

export function mediaBreakdown(items: LibraryItem[]) {
  return MEDIA_ORDER.map((kind) => ({ kind, ...librarySummary(items.filter((item) => item.kind === kind)) }));
}

export function formatHours(hours: number): string {
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(hours)}h`;
}

export function originCounts(items: LibraryItem[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) for (const origin of item.origins) counts.set(origin, (counts.get(origin) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// Used inside Obsidian’s frontmatter transaction.
export function markMovieWatched(properties: Frontmatter, date: string): void {
  if (!isMediaNote(properties, "movie")) throw new Error("This note is no longer a movie note.");
  properties.status = true;
  if (properties.finished === undefined || properties.finished === null || properties.finished === "") properties.finished = date;
  completePlannedPeriod(properties, date);
}
