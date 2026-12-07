export type Frontmatter = Record<string, unknown>;

export interface PsnGame {
  id: string;
  title: string;
  aliases: string[];
  hours?: number;
  lastPlayed?: string;
}

export interface GameNote {
  path: string;
  title: string;
  properties: Frontmatter;
}

export type SyncPatch = Record<string, string | number>;
export interface SyncMatch {
  game: PsnGame;
  note?: GameNote;
  reason: string;
  patch?: SyncPatch;
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item) => {
    if (typeof item !== "string") return [];
    const wiki = item.trim().match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    const markdown = item.trim().match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    const values = wiki ? [wiki[1].split("/").pop() || "", wiki[2] || ""] : [markdown ? markdown[1] : item];
    return values.map((text) => text.trim()).filter(Boolean);
  });
}

export type MediaKind = "game" | "movie" | "anime" | "book";

const MEDIA_TYPES: Record<MediaKind, string> = { game: "🎮", movie: "🎬", anime: "📺", book: "📚" };

export function isMediaNote(properties: Frontmatter, kind: MediaKind): boolean {
  return strings(properties.type).some((type) => type === MEDIA_TYPES[kind] || type.toLowerCase() === kind);
}

export function isGameNote(properties: Frontmatter): boolean {
  return isMediaNote(properties, "game");
}

export function normalizeTitle(title: string): string {
  return title.replace(/[®™©]/g, "").normalize("NFKC").toLowerCase()
    .replace(/[\p{P}\p{Z}]+/gu, " ").trim();
}

function noteId(note: GameNote): string {
  const value = note.properties.psn_id;
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function hasId(note: GameNote): boolean {
  const value = note.properties.psn_id;
  return value !== undefined && value !== null && value !== "";
}

function eligible(note: GameNote): boolean {
  if (!isGameNote(note.properties)) return false;
  const platforms = strings(note.properties.platform);
  return platforms.length === 0 || platforms.some((p) => /playstation|^ps[345]$|^psp$|^ps vita$/i.test(p));
}

function titles(note: GameNote): string[] {
  return [note.title, ...strings(note.properties.title), ...strings(note.properties.aliases)]
    .map(normalizeTitle).filter(Boolean);
}

export function makePatch(game: PsnGame, properties: Frontmatter, date: string): SyncPatch {
  const patch: SyncPatch = { psn_id: game.id };
  if (game.hours !== undefined) patch.playtime = game.hours;
  if (game.lastPlayed !== undefined) patch.last_played = game.lastPlayed;
  patch.synced = date;
  return Object.fromEntries(Object.entries(patch).filter(([key, value]) => properties[key] !== value));
}

export function matchGames(games: PsnGame[], notes: GameNote[], date: string): SyncMatch[] {
  const candidates = notes.filter((note) => isGameNote(note.properties));
  const results: SyncMatch[] = games.map((game) => {
    const id = game.id.toUpperCase();
    const ids = candidates.filter((note) => noteId(note) === id);
    if (ids.length > 1) return { game, reason: "Duplicate PSN ID in game notes" };
    const names = new Set([game.title, ...game.aliases].map(normalizeTitle).filter(Boolean));
    const matches = ids.length ? ids : candidates.filter((note) => eligible(note) && !hasId(note)
      && titles(note).some((name) => names.has(name)));
    if (matches.length !== 1) return { game, reason: matches.length ? "Ambiguous title" : "No matching note" };
    const note = matches[0];
    return { game, note, reason: ids.length ? "PSN ID" : "Exact title or alias", patch: makePatch(game, note.properties, date) };
  });
  // A note may match multiple PSN editions. Explicit IDs win; otherwise skip all.
  const targets = new Map<string, SyncMatch[]>();
  for (const result of results) if (result.note) {
    const group = targets.get(result.note.path) ?? [];
    group.push(result);
    targets.set(result.note.path, group);
  }
  for (const group of targets.values()) if (group.length > 1) {
    const explicit = group.filter((result) => result.reason === "PSN ID");
    for (const result of group) if (explicit.length !== 1 || result !== explicit[0]) {
      result.note = undefined;
      result.patch = undefined;
      result.reason = "Multiple PSN editions match the same note";
    }
  }
  return results;
}

export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Compare only identity and managed fields. Unrelated edits remain untouched.
export function canApplyPatch(before: Frontmatter, current: Frontmatter): boolean {
  return ["type", "title", "aliases", "platform", "psn_id", "playtime", "last_played", "synced"]
    .every((key) => JSON.stringify(before[key]) === JSON.stringify(current[key]));
}

export function applyPatch(properties: Frontmatter, patch: SyncPatch): void {
  for (const key of ["psn_id", "playtime", "last_played", "synced"]) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) properties[key] = patch[key];
  }
}
