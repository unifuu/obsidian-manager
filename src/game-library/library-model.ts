import type { Frontmatter } from "./matching";

export type LibraryStatus = "playing" | "completed" | "on-hold" | "not-started";
export type LibrarySort = "title" | "last-played" | "playtime" | "released" | "rating" | "progress";
export interface LibraryGame {
  path: string;
  title: string;
  aliases: string[];
  platforms: string[];
  status: LibraryStatus;
  playtime?: number;
  lastPlayed?: string;
  released?: string;
  rating?: string;
  ratingValue?: number;
  progress?: number;
  chapters?: number;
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

export function numeric(value: unknown): number | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "number" && (typeof first !== "string" || !first.trim())) return undefined;
  const result = Number(first);
  return Number.isFinite(result) && result >= 0 ? result : undefined;
}

function dateValue(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (first instanceof Date && Number.isFinite(first.getTime())) return first.toISOString().slice(0, 10);
  if (typeof first !== "string" || !/^\d{4}(?:-\d{2}-\d{2})?(?:T.*)?$/.test(first)) return undefined;
  return first.slice(0, 10);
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
  if (status === "completed" || status === "finished") return "completed";
  if (status === "playing" || status === "in progress") return "playing";
  if (status === "on hold" || status === "paused" || status === "suspended") return "on-hold";
  if (status === "wishlist" || status === "not started" || status === "backlog") return "not-started";
  if (dateValue(properties.finished)) return "completed";
  if ((numeric(properties.progress) ?? 0) > 0 || (numeric(properties.playtime) ?? 0) > 0 || dateValue(properties.started) || dateValue(properties.last_played)) return "on-hold";
  return "not-started";
}

export function toLibraryGame(path: string, basename: string, properties: Frontmatter): LibraryGame {
  const chapters = numeric(properties.chapters);
  const progress = numeric(properties.progress);
  return {
    path, title: labelValues(properties.title)[0] || basename,
    aliases: [...new Set([basename, ...labelValues(properties.aliases)])],
    platforms: [...new Set(labelValues(properties.platform))],
    status: libraryStatus(properties),
    playtime: numeric(properties.playtime), lastPlayed: dateValue(properties.last_played),
    released: dateValue(properties.released), synced: dateValue(properties.synced),
    progress: progress === undefined ? undefined : Math.floor(progress),
    chapters: chapters === undefined || chapters < 1 ? undefined : Math.floor(chapters),
    ...ratingInfo(properties.rating)
  };
}

export function progressPercent(game: LibraryGame): number | undefined {
  if (game.chapters === undefined || game.progress === undefined) return undefined;
  return Math.min(100, Math.round(game.progress / game.chapters * 100));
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

export function filterLibrary(games: LibraryGame[], options: { query: string; status: LibraryStatus | "all"; platform: string; sort: LibrarySort }): LibraryGame[] {
  const query = searchText(options.query.trim());
  return games.filter((game) => (options.status === "all" || game.status === options.status)
    && (!options.platform || game.platforms.includes(options.platform))
    && (!query || [game.title, ...game.aliases, ...game.platforms].some((text) => searchText(text).includes(query))))
    .sort((a, b) => {
      let result = 0;
      switch (options.sort) {
        case "playtime": result = compareOptionalNumber(a.playtime, b.playtime); break;
        case "last-played": result = compareOptionalDate(a.lastPlayed, b.lastPlayed); break;
        case "released": result = compareOptionalDate(a.released, b.released); break;
        case "rating": result = compareOptionalNumber(a.ratingValue, b.ratingValue); break;
        case "progress": result = compareOptionalNumber(progressPercent(a), progressPercent(b)); break;
      }
      return result || a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
    });
}

export function librarySummary(games: LibraryGame[]) {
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

export function formatHours(hours: number): string {
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(hours)}h`;
}
