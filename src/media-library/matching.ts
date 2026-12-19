export type Frontmatter = Record<string, unknown>;

export interface PsnGame {
  id: string;
  title: string;
  aliases: string[];
  coverUrl?: string;
  fallbackCoverUrl?: string;
  hours?: number;
  lastPlayed?: string;
}

export type GameSyncService = "psn" | "steam" | "nintendo";

interface SyncServiceConfig {
  label: string;
  idProperty: string;
  hoursProperty: string;
  lastPlayedProperty: string;
  syncedProperty: string;
  platform: RegExp;
}

const SYNC_SERVICES: Record<GameSyncService, SyncServiceConfig> = {
  psn: {
    label: "PSN", idProperty: "psn_id", hoursProperty: "psn_playtime", lastPlayedProperty: "psn_last_played", syncedProperty: "psn_synced",
    platform: /playstation|^ps[345]$|^psp$|^ps vita$/i
  },
  steam: {
    label: "Steam", idProperty: "steam_id", hoursProperty: "steam_playtime", lastPlayedProperty: "steam_last_played", syncedProperty: "steam_synced",
    platform: /steam|windows|^pc$|mac|linux/i
  },
  nintendo: {
    label: "Nintendo", idProperty: "nintendo_id", hoursProperty: "nintendo_playtime", lastPlayedProperty: "nintendo_last_played", syncedProperty: "nintendo_synced",
    platform: /nintendo|switch|wii|3ds|^ds$/i
  }
};

const PSN_SHORT_TITLES = new Map([
  [normalizeTitle("Marvel’s Spider-Man Remastered"), normalizeTitle("Spider-Man Remastered")]
]);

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
  manual?: boolean;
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

function noteId(note: GameNote, config: SyncServiceConfig): string {
  const value = note.properties[config.idProperty];
  if (config.idProperty === "steam_id" && typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function hasId(note: GameNote, config: SyncServiceConfig): boolean {
  const value = note.properties[config.idProperty];
  return value !== undefined && value !== null && value !== "";
}

function eligible(note: GameNote, config: SyncServiceConfig): boolean {
  if (!isGameNote(note.properties)) return false;
  const platforms = strings(note.properties.platform);
  return platforms.length === 0 || platforms.some((platform) => config.platform.test(platform));
}

export function gameNoteTitles(note: GameNote): string[] {
  return [note.title, ...strings(note.properties.title), ...strings(note.properties.aliases)]
    .map(normalizeTitle).filter(Boolean);
}

export function makePatch(game: PsnGame, properties: Frontmatter, date: string): SyncPatch {
  return makeServicePatch("psn", game, properties, date);
}

export function makeServicePatch(service: GameSyncService, game: PsnGame, properties: Frontmatter, date: string): SyncPatch {
  const config = SYNC_SERVICES[service];
  const patch: SyncPatch = service === "nintendo" ? {} : { [config.idProperty]: game.id };
  if (game.hours !== undefined) patch[config.hoursProperty] = game.hours;
  if (game.lastPlayed !== undefined) patch[config.lastPlayedProperty] = game.lastPlayed;
  patch[config.syncedProperty] = date;
  return Object.fromEntries(Object.entries(patch).filter(([key, value]) => properties[key] !== value));
}

export function matchGames(games: PsnGame[], notes: GameNote[], date: string): SyncMatch[] {
  return matchServiceGames("psn", games, notes, date);
}

export function matchServiceGames(service: GameSyncService, games: PsnGame[], notes: GameNote[], date: string): SyncMatch[] {
  const config = SYNC_SERVICES[service];
  const candidates = notes.filter((note) => isGameNote(note.properties));
  const results: SyncMatch[] = games.map((game) => {
    const id = game.id.toUpperCase();
    const ids = candidates.filter((note) => noteId(note, config) === id);
    if (ids.length > 1) return { game, reason: `Duplicate ${config.label} ID in game notes` };
    const names = new Set([game.title, ...game.aliases].map(normalizeTitle).filter(Boolean));
    const titleCandidates = ids.length ? [] : candidates.filter((note) => eligible(note, config) && !hasId(note, config));
    const matchTitles = (names: Set<string>) => titleCandidates.filter((note) => gameNoteTitles(note).some((name) => names.has(name)));
    let matches = ids.length ? ids : matchTitles(names);
    let reason = ids.length ? `${config.label} ID` : "Exact title or alias";
    if (!matches.length && service === "psn") {
      const shortTitles = new Set([...names].map((name) => PSN_SHORT_TITLES.get(name)).filter((name) => name !== undefined));
      if (shortTitles.size) {
        matches = matchTitles(shortTitles);
        reason = "Known PlayStation short title";
      }
    }
    if (matches.length !== 1) return { game, reason: matches.length ? "Ambiguous title" : "No matching note" };
    const note = matches[0];
    return { game, note, reason, patch: makeServicePatch(service, game, note.properties, date) };
  });
  // A note may match multiple external editions. Explicit IDs win; otherwise skip all.
  const targets = new Map<string, SyncMatch[]>();
  for (const result of results) if (result.note) {
    const group = targets.get(result.note.path) ?? [];
    group.push(result);
    targets.set(result.note.path, group);
  }
  for (const group of targets.values()) if (group.length > 1) {
    const explicit = group.filter((result) => result.reason === `${config.label} ID`);
    for (const result of group) if (explicit.length !== 1 || result !== explicit[0]) {
      result.note = undefined;
      result.patch = undefined;
      result.reason = `Multiple ${config.label} editions match the same note`;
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
  return ["type", "title", "aliases", "platform", "psn_id", "psn_playtime", "psn_last_played", "psn_synced", "playtime", "last_played", "synced", "steam_id", "steam_playtime", "steam_last_played", "steam_synced", "nintendo_id", "nintendo_playtime", "nintendo_last_played", "nintendo_synced"]
    .every((key) => JSON.stringify(before[key]) === JSON.stringify(current[key]));
}

export function applyPatch(properties: Frontmatter, patch: SyncPatch): void {
  for (const key of ["psn_id", "psn_playtime", "psn_last_played", "psn_synced", "playtime", "last_played", "synced", "steam_id", "steam_playtime", "steam_last_played", "steam_synced", "nintendo_id", "nintendo_playtime", "nintendo_last_played", "nintendo_synced"]) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) properties[key] = patch[key];
  }
}
