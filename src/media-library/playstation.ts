import { localDate, PsnGame } from "./matching";

const AUTH_URL = "https://ca.account.sony.com/api/authz/v3/oauth";
const LIBRARY_URL = "https://m.np.playstation.com/api/gamelist/v2/users/me/titles";
const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const REDIRECT = "com.scee.psxandroid.scecompcall://redirect";
const SCOPE = "psn:mobile.v2.core psn:clientapp";

export interface HttpResponse { status: number; location?: string; body: string }
export type HttpRequest = (url: string, method: "GET" | "POST", headers: Record<string, string>, body?: string) => Promise<HttpResponse>;

export function parsePlaytime(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!match || !match.slice(1).some((part) => part !== undefined)) return undefined;
  const hours = Number(match[1] || 0) * 24 + Number(match[2] || 0) + Number(match[3] || 0) / 60 + Number(match[4] || 0) / 3600;
  return Number.isFinite(hours) ? Math.round(hours * 100) / 100 : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function parseObject(body: string): Record<string, unknown> {
  try {
    const parsed = record(JSON.parse(body));
    if (parsed) return parsed;
  } catch { /* Never expose response bodies containing credentials. */ }
  throw new Error("PSN returned an invalid response.");
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function playStationImageUrl(value: unknown): string | undefined {
  const source = str(value);
  if (!source) return undefined;
  try {
    const url = new URL(source);
    if (url.protocol === "https:" && !url.username && !url.password &&
      /(^|\.)playstation\.(com|net)$/.test(url.hostname)) return url.href;
  } catch { /* Titles can be returned without usable artwork. */ }
  return undefined;
}

export function parseGame(value: unknown): PsnGame | undefined {
  const item = record(value);
  if (!item) return undefined;
  const id = str(item.titleId);
  const title = str(item.localizedName) ?? str(item.name);
  if (!id || !title) return undefined;
  const aliases = [...new Set([str(item.name), str(item.localizedName)].filter((v): v is string => !!v && v !== title))];
  const timestamp = str(item.lastPlayedDateTime);
  const date = timestamp ? new Date(timestamp) : undefined;
  const coverUrl = playStationImageUrl(item.localizedImageUrl) ?? playStationImageUrl(item.imageUrl);
  return { id, title, aliases, ...(coverUrl ? { coverUrl } : {}), hours: parsePlaytime(item.playDuration), lastPlayed: date && Number.isFinite(date.getTime()) ? localDate(date) : undefined };
}

export class PlayStationProvider {
  constructor(private request: HttpRequest) {}

  async authenticate(npsso: string, clientSecret: string): Promise<string> {
    if (!/^[A-Za-z0-9_-]{64}$/.test(npsso)) throw new Error("Enter a valid 64-character NPSSO token.");
    if (!clientSecret || /[\r\n]/.test(clientSecret)) throw new Error("Configure the PSN OAuth client secret first.");
    const authorization = clientSecret.startsWith("Basic ")
      ? clientSecret : `Basic ${Buffer.from(`${CLIENT_ID}:${clientSecret}`, "utf8").toString("base64")}`;
    if (!/^Basic [A-Za-z0-9+/]+={0,2}$/.test(authorization) || !Buffer.from(authorization.slice(6), "base64").toString("utf8").startsWith(`${CLIENT_ID}:`)) {
      throw new Error("The OAuth authorization must use the documented PSN mobile client ID.");
    }
    const query = new URLSearchParams({ access_type: "offline", client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: "code", scope: SCOPE });
    const auth = await this.request(`${AUTH_URL}/authorize?${query}`, "GET", { Cookie: `npsso=${npsso}` });
    let code: string | null = null;
    if (auth.status >= 300 && auth.status < 400 && auth.location) {
      try {
        const target = new URL(auth.location);
        if (target.protocol === "com.scee.psxandroid.scecompcall:" && target.hostname === "redirect") code = target.searchParams.get("code");
      } catch { /* Invalid redirect. */ }
    }
    if (!code) throw new Error("PSN sign-in failed. Check or renew your NPSSO token.");
    const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, token_format: "jwt", scope: SCOPE }).toString();
    const token = await this.request(`${AUTH_URL}/token`, "POST", {
      Authorization: authorization,
      "Content-Type": "application/x-www-form-urlencoded"
    }, body);
    if (token.status !== 200) throw new Error(`PSN token exchange failed (HTTP ${token.status}). Check your OAuth client configuration.`);
    const accessToken = str(parseObject(token.body).access_token);
    if (!accessToken) throw new Error("PSN did not return an access token.");
    return accessToken;
  }

  async fetchLibrary(accessToken: string): Promise<PsnGame[]> {
    const games = new Map<string, PsnGame>();
    const seenOffsets = new Set<number>();
    let offset = 0;
    for (let page = 0; page < 500; page++) {
      if (seenOffsets.has(offset)) throw new Error("PSN returned invalid pagination.");
      seenOffsets.add(offset);
      const query = new URLSearchParams({ limit: "100", offset: String(offset) });
      const response = await this.request(`${LIBRARY_URL}?${query}`, "GET", { Authorization: `Bearer ${accessToken}` });
      if (response.status !== 200) throw new Error(`PSN library request failed (HTTP ${response.status}).`);
      const payload = parseObject(response.body);
      if (!Array.isArray(payload.titles) || payload.error) throw new Error("PSN returned an invalid game list.");
      for (const item of payload.titles) {
        const game = parseGame(item);
        if (game) games.set(game.id.toUpperCase(), game);
      }
      const next = payload.nextOffset;
      if (next === null || next === undefined) {
        if (typeof payload.totalItemCount === "number" && offset + payload.titles.length < payload.totalItemCount) {
          if (!payload.titles.length) throw new Error("PSN returned an incomplete game list.");
          offset += payload.titles.length;
          continue;
        }
        return [...games.values()];
      }
      if (typeof next !== "number" || !Number.isSafeInteger(next) || next <= offset) throw new Error("PSN returned invalid pagination.");
      offset = next;
    }
    throw new Error("PSN library exceeded the synchronization page limit.");
  }
}
