import { normalizeTitle, PsnGame } from "./matching";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function valueText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function valueHours(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value * 100) / 100;
}

function valueDate(value: unknown): string | undefined {
  const text = valueText(value);
  if (!text) return undefined;
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? text.slice(0, 10) : undefined;
}

function aliases(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map(item => item.trim()))] : [];
}

/** Parse a user-exported Nintendo play-history JSON document without contacting Nintendo. */
export function parseNintendoImport(source: string): PsnGame[] {
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error("Nintendo import must be valid JSON."); }
  const items = Array.isArray(parsed) ? parsed : record(parsed)?.games;
  if (!Array.isArray(items)) throw new Error('Nintendo import must contain a "games" array.');
  const ids = new Set<string>();
  const games = items.map((item, index) => {
    const game = record(item);
    const title = valueText(game?.title);
    if (!title) throw new Error(`Nintendo game ${index + 1} needs a title.`);
    const normalizedTitle = normalizeTitle(title);
    const id = valueText(game?.id) ?? (normalizedTitle ? `title:${normalizedTitle}` : undefined);
    if (!id || ids.has(id.toUpperCase())) throw new Error(`Nintendo game ${index + 1} has a duplicate or invalid ID.`);
    ids.add(id.toUpperCase());
    const playtime = valueHours(game?.playtime_hours ?? game?.hours);
    const lastPlayed = valueDate(game?.last_played ?? game?.lastPlayed);
    if (playtime === undefined && lastPlayed === undefined) throw new Error(`Nintendo game ${index + 1} needs playtime_hours or last_played.`);
    return { id, title, aliases: aliases(game?.aliases), hours: playtime, lastPlayed };
  });
  if (!games.length) throw new Error("Nintendo import does not contain any games.");
  return games;
}
