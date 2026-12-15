import { localDate, PsnGame } from "./matching";
import { HttpRequest } from "./playstation";

const OWNED_GAMES_URL = "https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function hours(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value / 60 * 100) / 100;
}

function date(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return undefined;
  const result = new Date(value * 1000);
  return Number.isFinite(result.getTime()) ? localDate(result) : undefined;
}

export function parseSteamGame(value: unknown): PsnGame | undefined {
  const game = record(value);
  const appIdValue = game?.appid;
  const appId = typeof appIdValue === "number" && Number.isSafeInteger(appIdValue) && appIdValue > 0 ? String(appIdValue) : undefined;
  const title = text(game?.name);
  if (!appId || !title) return undefined;
  const iconHash = text(game?.img_icon_url);
  const fallbackCoverUrl = iconHash && /^[a-f0-9]{40}$/i.test(iconHash)
    ? `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`
    : undefined;
  return {
    id: appId,
    title,
    aliases: [],
    coverUrl: `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`,
    ...(fallbackCoverUrl ? { fallbackCoverUrl } : {}),
    hours: hours(game?.playtime_forever),
    lastPlayed: date(game?.rtime_last_played)
  };
}

export class SteamProvider {
  constructor(private request: HttpRequest) {}

  async fetchLibrary(apiKey: string, steamId: string): Promise<PsnGame[]> {
    if (!apiKey.trim()) throw new Error("Configure a Steam Web API key first.");
    if (!/^\d{17}$/.test(steamId.trim())) throw new Error("Enter a 17-digit SteamID64.");
    const query = new URLSearchParams({
      key: apiKey.trim(), steamid: steamId.trim(), include_appinfo: "1", include_played_free_games: "1", format: "json"
    });
    const response = await this.request(`${OWNED_GAMES_URL}?${query}`, "GET", {});
    if (response.status !== 200) throw new Error(`Steam library request failed (HTTP ${response.status}). Check the API key, SteamID64, and profile privacy.`);
    let payload: Record<string, unknown> | undefined;
    try { payload = record(JSON.parse(response.body)); } catch { /* Do not expose API responses. */ }
    const library = record(payload?.response);
    const games = library?.games;
    if (library?.game_count === 0) return [];
    if (!Array.isArray(games)) throw new Error("Steam returned an invalid game list. Check that game details are visible to the API key.");
    return games.map(parseSteamGame).filter((game): game is PsnGame => !!game);
  }
}
