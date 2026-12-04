import { App, FuzzyMatch, FuzzySuggestModal, Notice, requestUrl, TFile } from "obsidian";
import { resolveSeriesNoteName, SERIES_OPTIONS_FOLDER } from "./series-reference";
import { TMDBClient, TMDBMovieCandidate, TMDBMovieDetails } from "./tmdb";
import { preferredTraditionalChineseTitle, toTraditional } from "./traditional-chinese";
import { mergeGameSearchResults } from "./game-search-ranking";

export interface MetadataSettings {
  twitchClientId: string;
  twitchClientSecret: string;
  tmdbApiKey: string;
  accessToken: string;
  tokenExpiresAt: number;
  alwaysAskWhenMultiple: boolean;
  aliasesInTraditionalChinese: boolean;
}

export const DEFAULT_METADATA_SETTINGS: MetadataSettings = {
  twitchClientId: "",
  twitchClientSecret: "",
  tmdbApiKey: "",
  accessToken: "",
  tokenExpiresAt: 0,
  alwaysAskWhenMultiple: true,
  aliasesInTraditionalChinese: false
};

export function normalizeMetadataSettings(source: Partial<MetadataSettings> | null | undefined): MetadataSettings {
  return {
    twitchClientId: typeof source?.twitchClientId === "string" ? source.twitchClientId : "",
    twitchClientSecret: typeof source?.twitchClientSecret === "string" ? source.twitchClientSecret : "",
    tmdbApiKey: typeof source?.tmdbApiKey === "string" ? source.tmdbApiKey : "",
    accessToken: typeof source?.accessToken === "string" ? source.accessToken : "",
    tokenExpiresAt: Number.isFinite(source?.tokenExpiresAt) ? source!.tokenExpiresAt! : 0,
    alwaysAskWhenMultiple: source?.alwaysAskWhenMultiple !== false,
    aliasesInTraditionalChinese: source?.aliasesInTraditionalChinese === true
  };
}

type Game = {
  id: number;
  name: string;
  game_type?: number;
  version_parent?: number;
  first_release_date?: number;
  cover?: { image_id: string };
  platforms?: { name: string }[];
  collection?: { name: string };
  franchises?: { name: string }[];
  involved_companies?: { developer: boolean; company: { name: string; country?: number } }[];
};

type Country = {
  code: string;
  name: string;
  numericCode?: string;
};

type RestCountry = {
  cca2?: string;
  ccn3?: string;
  name?: { common?: string };
};

type WikidataSearchResponse = {
  search?: { id: string; label?: string; description?: string }[];
};

type WikidataEntityResponse = {
  entities?: Record<string, {
    labels?: Record<string, { value?: string }>;
    claims?: Record<string, WikidataClaim[]>;
  }>;
};

type WikidataClaim = {
  mainsnak?: { datavalue?: { value?: unknown } };
  qualifiers?: Record<string, Array<{ datavalue?: { value?: unknown } }>>;
};

type Anime = {
  id: number;
  title: { romaji?: string; english?: string; native?: string };
  seasonYear?: number;
  format?: string;
  episodes?: number;
  coverImage?: { large?: string };
  startDate?: { year?: number; month?: number; day?: number };
  countryOfOrigin?: string;
  synonyms?: string[];
  studios?: { nodes?: { name: string; isAnimationStudio: boolean }[] };
};

type BangumiAnime = {
  id: number;
  name?: string;
  name_cn?: string;
  images?: { large?: string; common?: string; medium?: string };
};

type GoogleBooksVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publishedDate?: string;
    language?: string;
    publisher?: string;
    industryIdentifiers?: { type?: string; identifier?: string }[];
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
  };
};

type GoogleBooksCandidate = {
  id: string;
  label: string;
  description?: string;
  coverUrl?: string;
  authors: string[];
  language?: string;
  publisher?: string;
  fields: Record<string, unknown>;
};

type OpenLibraryBook = {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  isbn?: string[];
  language?: string[];
  publisher?: string[];
  edition_key?: string[];
};

const GAME_TYPE = "[[🎮]]";
const ANIME_TYPE = "[[📺]]";
const BOOK_TYPE = "[[📚]]";
const MOVIE_TYPE = "[[🎬]]";
const COUNTRY_OPTIONS_FOLDER = "☁️ Infra/Options/Countries";
const COUNTRY: Record<number, Country> = {
  840: { code: "US", name: "United States" }, 392: { code: "JP", name: "Japan" }, 826: { code: "GB", name: "United Kingdom" },
  276: { code: "DE", name: "Germany" }, 250: { code: "FR", name: "France" }, 124: { code: "CA", name: "Canada" },
  410: { code: "KR", name: "South Korea" }, 156: { code: "CN", name: "China" }, 158: { code: "TW", name: "Taiwan" },
  344: { code: "HK", name: "Hong Kong" }, 702: { code: "SG", name: "Singapore" }, 616: { code: "PL", name: "Poland" },
  528: { code: "NL", name: "Netherlands" }
};
const ANIME_COUNTRY: Record<string, string> = {
  JP: "[[🇯🇵 Japan]]", CN: "[[🇨🇳 China]]", KR: "[[🇰🇷 South Korea]]",
  TW: "[[🇹🇼 Taiwan]]", US: "[[🇺🇸 United States]]", GB: "[[🇬🇧 United Kingdom]]"
};

function languageLabel(language: string | undefined): string | undefined {
  if (language === "en" || language === "eng") return "English";
  return language;
}

function bookCandidateScore(candidate: GoogleBooksCandidate, title: string): number {
  return (normalizedTitle(candidate.label) === normalizedTitle(title) ? 100 : 0)
    + (candidate.language === "en" || candidate.language === "eng" ? 10 : 0)
    + (candidate.coverUrl ? 1 : 0);
}

function rankBookCandidates(candidates: GoogleBooksCandidate[], title: string): GoogleBooksCandidate[] {
  return [...candidates].sort((left, right) => bookCandidateScore(right, title) - bookCandidateScore(left, title));
}
const HISTORICAL_COUNTRY_NAMES: Record<string, string> = {
  "German Reich": "Germany",
  "West Germany": "Germany",
  "East Germany": "Germany",
  "United States of America": "United States"
};

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);
}

function first(value: unknown): string | undefined {
  return Array.isArray(value) ? value[0] : typeof value === "string" ? value : undefined;
}

function wiki(value: string): string { return `[[${value.trim()}]]`; }

function countryFlag(countryCode: string): string {
  return [...countryCode.toUpperCase()]
    .map((letter) => String.fromCodePoint(0x1F1A5 + letter.charCodeAt(0)))
    .join("");
}

function countryWikiLink(name: string): string {
  const canonicalName = HISTORICAL_COUNTRY_NAMES[name] ?? name;
  const country = Object.values(COUNTRY).find((item) => item.name === canonicalName);
  return wiki(country ? `${countryFlag(country.code)} ${country.name}` : canonicalName);
}

function normalizedTitle(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function bookDate(value: string | undefined): string | undefined {
  const match = value?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!match) return undefined;
  const [, year, month = "01", day = "01"] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== `${year}-${month}-${day}`
    ? undefined
    : `${year}-${month}-${day}`;
}

function preferredIsbn(values: string[]): string | undefined {
  return values
    .map((value) => value.replace(/[^0-9]/g, ""))
    .find((value) => /^\d{13}$/.test(value));
}

function hasEndDate(claim: WikidataClaim): boolean {
  return (claim.qualifiers?.P582 ?? []).some((qualifier) => {
    const value = qualifier.datavalue?.value;
    if (typeof value === "string") return value.trim().length > 0;
    return Boolean(value && typeof value === "object" && "time" in value
      && typeof value.time === "string" && value.time.trim().length > 0);
  });
}

function countryIdsFromCitizenshipClaims(claims: WikidataClaim[]): string[] {
  const activeClaims = claims.filter((claim) => !hasEndDate(claim));
  const relevantClaims = activeClaims.length ? activeClaims : claims;
  return relevantClaims
    .map((claim) => (claim.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((countryId): countryId is string => Boolean(countryId));
}

function entityIdsFromClaims(claims: Record<string, WikidataClaim[]> | undefined, property: string): string[] {
  return (claims?.[property] ?? [])
    .map((claim) => (claim.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((entityId): entityId is string => Boolean(entityId));
}

class ChoiceModal<T extends { label: string; description?: string; coverUrl?: string }> extends FuzzySuggestModal<T> {
  constructor(app: App, private items: T[], private choose: (item: T) => void, placeholder: string) {
    super(app); this.setPlaceholder(placeholder);
  }
  getItems(): T[] { return this.items; }
  getItemText(item: T): string { return `${item.label}${item.description ? ` — ${item.description}` : ""}`; }
  onChooseItem(item: T): void { this.choose(item); }
  renderSuggestion(match: FuzzyMatch<T>, el: HTMLElement): void {
    el.empty();
    const { item } = match;
    const row = el.createDiv({ cls: "obsidian-eve-metadata-choice" });
    const cover = row.createDiv({ cls: "obsidian-eve-metadata-choice-cover" });
    if (item.coverUrl) {
      const image = cover.createEl("img", { attr: { src: item.coverUrl, alt: "" } });
      image.addEventListener("error", () => {
        cover.empty();
        cover.addClass("is-missing");
        cover.setText("No cover");
      });
    } else {
      cover.addClass("is-missing");
      cover.setText("No cover");
    }
    const text = row.createDiv({ cls: "obsidian-eve-metadata-choice-text" });
    text.createDiv({ cls: "obsidian-eve-metadata-choice-title", text: item.label });
    if (item.description) text.createDiv({ cls: "obsidian-eve-metadata-choice-description", text: item.description });
  }
}

export class MetadataFiller {
  private countries: Promise<Country[]> | null = null;
  private tmdb: TMDBClient;

  constructor(
    private app: App,
    private getSettings: () => MetadataSettings,
    private saveSettings: () => Promise<void>
  ) {
    this.tmdb = new TMDBClient(() => this.getSettings().tmdbApiKey);
  }

  async fill(file: TFile): Promise<void> {
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    const type = first(frontmatter.type);
    const typeId = type?.trim().replace(/^\[\[|\]\]$/g, "").split("|", 1)[0].trim();
    const title = typeof frontmatter.title === "string" ? frontmatter.title.trim() : "";
    if (!title) return void new Notice("This note has no title yet, so metadata search cannot run.");
    if (type === GAME_TYPE || typeId === "🎮") return void await this.fillGame(file, title);
    if (type === ANIME_TYPE || typeId === "📺") return void await this.fillAnime(file, title);
    if (type === BOOK_TYPE || typeId === "📚") return void await this.fillBook(file, title);
    if (type === MOVIE_TYPE || typeId === "🎬") return void await this.fillMovie(file, title);
    new Notice(`Unsupported note type. Use ${GAME_TYPE} for games, ${ANIME_TYPE} for anime, ${BOOK_TYPE} for books, or ${MOVIE_TYPE} for movies.`);
  }

  private async fillMovie(file: TFile, title: string): Promise<void> {
    const notice = new Notice(`Searching TMDB for "${title}"…`, 0);
    try {
      const movies = await this.tmdb.searchMovies(title);
      notice.hide();
      if (!movies.length) return void new Notice(`No movie matching "${title}" was found on TMDB.`);
      const choose = (movie: TMDBMovieCandidate) => void this.applyMovie(file, movie);
      if (movies.length === 1 || !this.getSettings().alwaysAskWhenMultiple) choose(movies[0]);
      else new ChoiceModal(this.app, movies, choose, "Choose the correct movie…").open();
    } catch (error) {
      notice.hide();
      console.error(error);
      new Notice(`TMDB query failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async applyMovie(file: TFile, movie: TMDBMovieCandidate): Promise<void> {
    const notice = new Notice("Fetching TMDB details…", 0);
    try {
      const details = await this.tmdb.getMovieDetails(movie.id);
      notice.hide();
      const fields: Record<string, unknown> = {};
      const origin = await this.movieCountryOrigin(details);
      if (origin) fields.origin = origin;
      if (details.directors?.length) fields.director = details.directors.map(wiki);
      const series = details.series ? this.seriesReference(details.series) : undefined;
      if (series) fields.series = series;
      if (details.released) fields.released = details.released;
      if (details.cover) fields.cover = details.cover;
      if (details.aliases?.length) fields.aliases = details.aliases;
      await this.applyEmptyFields(file, fields, `Matched "${movie.label}"`);
    } catch (error) {
      notice.hide();
      console.error(error);
      new Notice(`Could not load movie details: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async fillBook(file: TFile, title: string): Promise<void> {
    const notice = new Notice(`Searching book catalogs for "${title}"…`, 0);
    try {
      const candidates = await this.searchBooks(title);
      notice.hide();
      if (!candidates.length) return void new Notice(`No book matching "${title}" was found.`);
      const choose = (candidate: GoogleBooksCandidate) => void this.applyBook(file, candidate);
      if (candidates.length === 1 || !this.getSettings().alwaysAskWhenMultiple) choose(candidates[0]);
      else new ChoiceModal(this.app, candidates, choose, "Choose the correct book…").open();
    } catch (error) {
      notice.hide(); console.error(error); new Notice(`Book metadata query failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async applyBook(file: TFile, candidate: GoogleBooksCandidate): Promise<void> {
    const fields = { ...candidate.fields };
    try {
      const openLibrary = await this.searchOpenLibraryBooks(candidate.label, candidate.authors.join(", "));
      const matchingBook = openLibrary.find((book) => normalizedTitle(book.label) === normalizedTitle(candidate.label)) ?? openLibrary[0];
      if (matchingBook?.fields.cover && !fields.cover) fields.cover = matchingBook.fields.cover;
      if (matchingBook?.fields.isbn && !fields.isbn) fields.isbn = matchingBook.fields.isbn;
    } catch (error) {
      console.warn(`Could not find a cover for "${candidate.label}" on Open Library.`, error);
    }
    if (this.getSettings().aliasesInTraditionalChinese) {
      try {
        const alias = await this.traditionalChineseBookAlias(candidate.label);
        if (alias) fields.aliases = [alias];
      } catch (error) {
        console.warn(`Could not find a Traditional Chinese title for "${candidate.label}".`, error);
      }
    }
    try {
      const origin = await this.findBookOrigin(candidate.label) ?? await this.findAuthorOrigin(candidate.authors);
      if (origin) fields.origin = origin;
    } catch (error) {
      console.warn(`Could not find author origin for "${candidate.label}".`, error);
    }
    await this.applyEmptyFields(file, fields, `Matched "${candidate.label}"`);
  }

  private async findAuthorOrigin(authors: string[]): Promise<string | undefined> {
    const authorIds = (await Promise.all(authors.map((author) => this.findWikidataAuthor(author)))).filter((id): id is string => Boolean(id));
    if (!authorIds.length) return undefined;
    const authorResponse = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: authorIds.join("|"), props: "claims", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    const authorEntities = (authorResponse.json as WikidataEntityResponse).entities ?? {};
    const countryIds = [...new Set(authorIds.flatMap((id) =>
      countryIdsFromCitizenshipClaims(authorEntities[id]?.claims?.P27 ?? [])
    ))];
    if (!countryIds.length) return undefined;
    const countryResponse = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: countryIds.join("|"), props: "labels", languages: "en", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    const countries = (countryResponse.json as WikidataEntityResponse).entities ?? {};
    return this.countryOriginFromEntities(countryIds, countries);
  }

  private async findBookOrigin(title: string): Promise<string | undefined> {
    const workId = await this.findWikidataWork(title);
    if (!workId) return undefined;
    const response = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: workId, props: "claims", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    const claims = (response.json as WikidataEntityResponse).entities?.[workId]?.claims;
    const countryIds = entityIdsFromClaims(claims, "P495");
    const fallbackIds = countryIds.length ? countryIds : entityIdsFromClaims(claims, "P17");
    if (!fallbackIds.length) return undefined;
    const countryResponse = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: fallbackIds.join("|"), props: "labels", languages: "en", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    return this.countryOriginFromEntities(fallbackIds, (countryResponse.json as WikidataEntityResponse).entities ?? {});
  }

  private countryOriginFromEntities(countryIds: string[], countries: NonNullable<WikidataEntityResponse["entities"]>): string | undefined {
    const links = countryIds
      .map((id) => countries[id]?.labels?.en?.value?.trim())
      .filter((label): label is string => Boolean(label))
      .map(countryWikiLink);
    return links.length ? [...new Set(links)].join(", ") : undefined;
  }

  private async findWikidataWork(title: string): Promise<string | undefined> {
    const response = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbsearchentities", search: title, language: "en", uselang: "en", type: "item", limit: "10", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    const normalized = normalizedTitle(title);
    const exactMatches = ((response.json as WikidataSearchResponse).search ?? [])
      .filter((candidate) => normalizedTitle(candidate.label ?? "") === normalized);
    return exactMatches.find((candidate) => /\b(?:novel|book|literary work)\b/i.test(candidate.description ?? ""))?.id
      ?? exactMatches[0]?.id;
  }

  private async traditionalChineseBookAlias(title: string): Promise<string | undefined> {
    const workId = await this.findWikidataWork(title);
    if (!workId) return undefined;
    const response = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: workId, props: "labels", languages: "zh-hk|zh-tw|zh-hant|zh", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    return preferredTraditionalChineseTitle((response.json as WikidataEntityResponse).entities?.[workId]?.labels);
  }

  private async findWikidataAuthor(name: string): Promise<string | undefined> {
    const response = await requestUrl({
      url: `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbsearchentities", search: name, language: "en", uselang: "en", type: "item", limit: "10", format: "json", origin: "*" }).toString()}`,
      method: "GET"
    });
    const normalizedName = normalizedTitle(name);
    const candidates = (response.json as WikidataSearchResponse).search ?? [];
    return candidates.find((candidate) => normalizedTitle(candidate.label ?? "") === normalizedName)?.id
      ?? candidates.find((candidate) => {
        const label = normalizedTitle(candidate.label ?? "");
        return label.includes(normalizedName) || normalizedName.includes(label);
      })?.id;
  }

  private async searchBooks(title: string): Promise<GoogleBooksCandidate[]> {
    const titleAndAuthor = title.match(/^(.+?)\s+-\s+(.+)$/);
    const query = titleAndAuthor
      ? `intitle:${titleAndAuthor[1]} inauthor:${titleAndAuthor[2]}`
      : `intitle:${title}`;
    try {
      const response = await requestUrl({
        url: `https://www.googleapis.com/books/v1/volumes?${new URLSearchParams({ q: query, maxResults: "10", printType: "books" }).toString()}`,
        method: "GET"
      });
      const volumes = (response.json as { items?: GoogleBooksVolume[] }).items ?? [];
      const candidates = volumes.flatMap((volume): GoogleBooksCandidate[] => {
        const info = volume.volumeInfo;
        if (!volume.id || !info?.title) return [];
        const fields: Record<string, unknown> = {};
        const authors = [...new Set(info.authors ?? [])];
        if (authors.length) fields.author = authors.map(wiki);
        const released = bookDate(info.publishedDate);
        if (released) fields.released = released;
        const isbn = preferredIsbn((info.industryIdentifiers ?? []).map((identifier) => identifier.identifier ?? ""));
        if (isbn) fields.isbn = isbn;
        const cover = info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail;
        if (cover) fields.cover = cover.replace(/^http:/, "https:");
        return [{
          id: volume.id,
          label: info.title,
          description: [authors.join(", "), info.publishedDate, languageLabel(info.language), info.publisher].filter(Boolean).join(" — ") || undefined,
          coverUrl: typeof fields.cover === "string" ? fields.cover : undefined,
          authors,
          language: info.language,
          publisher: info.publisher,
          fields
        }];
      });
      if (candidates.length) return rankBookCandidates(candidates, titleAndAuthor?.[1] ?? title);
    } catch (error) {
      console.warn("Google Books lookup failed; trying Open Library.", error);
    }

    return await this.searchOpenLibraryBooks(titleAndAuthor?.[1] ?? title, titleAndAuthor?.[2]);
  }

  private async searchOpenLibraryBooks(title: string, author?: string): Promise<GoogleBooksCandidate[]> {
    const params = new URLSearchParams({
      title,
      limit: "10",
      fields: "key,title,author_name,first_publish_year,cover_i,isbn,language,publisher,edition_key"
    });
    if (author) params.set("author", author);
    const response = await requestUrl({
      url: `https://openlibrary.org/search.json?${params.toString()}`,
      method: "GET"
    });
    const books = (response.json as { docs?: OpenLibraryBook[] }).docs ?? [];
    const candidates = books.flatMap((book): GoogleBooksCandidate[] => {
      if (!book.key || !book.title) return [];
      const fields: Record<string, unknown> = {};
      const authors = [...new Set(book.author_name ?? [])];
      const language = book.language?.includes("eng") ? "en" : book.language?.[0];
      const publisher = book.publisher?.[0];
      const editionKey = book.edition_key?.[0];
      if (authors.length) fields.author = authors.map(wiki);
      if (Number.isSafeInteger(book.first_publish_year)) fields.released = `${book.first_publish_year}-01-01`;
      const isbn = preferredIsbn(book.isbn ?? []);
      if (isbn) fields.isbn = isbn;
      if (Number.isSafeInteger(book.cover_i)) fields.cover = `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg`;
      else if (editionKey) fields.cover = `https://covers.openlibrary.org/b/olid/${editionKey}-M.jpg?default=false`;
      return [{
        id: book.key,
        label: book.title,
        description: [authors.join(", "), book.first_publish_year, languageLabel(language), publisher].filter(Boolean).join(" — ") || undefined,
        coverUrl: typeof fields.cover === "string" ? fields.cover : undefined,
        authors,
        language,
        publisher,
        fields
      }];
    });
    return rankBookCandidates(candidates, title);
  }

  private async token(): Promise<string> {
    const settings = this.getSettings();
    if (!settings.twitchClientId || !settings.twitchClientSecret) {
      throw new Error("Configure the IGDB Client ID and Client Secret in Obsidian Manager settings first.");
    }
    if (settings.accessToken && Date.now() < settings.tokenExpiresAt - 60_000) return settings.accessToken;
    const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(settings.twitchClientId)}&client_secret=${encodeURIComponent(settings.twitchClientSecret)}&grant_type=client_credentials`;
    const response = await requestUrl({ url, method: "POST" });
    const token = response.json as { access_token: string; expires_in: number };
    settings.accessToken = token.access_token;
    settings.tokenExpiresAt = Date.now() + token.expires_in * 1000;
    await this.saveSettings();
    return token.access_token;
  }

  private async fillGame(file: TFile, title: string): Promise<void> {
    const notice = new Notice(`Searching IGDB for "${title}"…`, 0);
    try {
      const token = await this.token();
      const escapedTitle = title.replace(/"/g, "\\\"");
      const fields = "name,game_type,version_parent,first_release_date,cover.image_id,platforms.name,collection.name,franchises.name,involved_companies.developer,involved_companies.company.name,involved_companies.company.country";
      const searchRequest = requestUrl({
        url: "https://api.igdb.com/v4/games", method: "POST",
        headers: { "Client-ID": this.getSettings().twitchClientId, Authorization: `Bearer ${token}`, "Content-Type": "text/plain" },
        body: `search "${escapedTitle}"; fields ${fields}; limit 10;`
      });
      const mainGameRequest = requestUrl({
        url: "https://api.igdb.com/v4/games", method: "POST",
        headers: { "Client-ID": this.getSettings().twitchClientId, Authorization: `Bearer ${token}`, "Content-Type": "text/plain" },
        body: `search "${escapedTitle}"; where game_type = 0; fields ${fields}; limit 10;`
      }).catch((error) => {
        console.warn(`Could not load main-game matches for "${title}".`, error);
        return undefined;
      });
      const [searchResponse, mainGameResponse] = await Promise.all([searchRequest, mainGameRequest]);
      const games = mergeGameSearchResults(mainGameResponse?.json as Game[] ?? [], searchResponse.json as Game[], title);
      notice.hide();
      if (!games.length) return void new Notice(`No game matching "${title}" was found on IGDB.`);
      const choose = (game: Game) => void this.applyGame(file, game);
      if (games.length === 1 || !this.getSettings().alwaysAskWhenMultiple) choose(games[0]);
      else {
        const choices = games.map((game) => ({
          game,
          label: game.name,
          description: game.first_release_date ? String(new Date(game.first_release_date * 1000).getFullYear()) : undefined,
          coverUrl: game.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${game.cover.image_id}.jpg` : undefined
        }));
        new ChoiceModal(this.app, choices, (choice) => void this.applyGame(file, choice.game), "Choose the correct game…").open();
      }
    } catch (error) {
      notice.hide(); console.error(error); new Notice(`IGDB query failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async applyGame(file: TFile, game: Game): Promise<void> {
    const companies = game.involved_companies ?? [];
    const selected = companies.filter((company) => company.developer);
    const relevant = selected.length ? selected : companies;
    const fields: Record<string, unknown> = {};
    const studios = [...new Set(relevant.map((company) => company.company?.name).filter(Boolean))] as string[];
    if (studios.length) fields.studio = studios.map(wiki);
    const country = relevant.find((company) => company.company?.country)?.company.country;
    const platforms = [...new Set((game.platforms ?? []).map((platform) => this.platform(platform.name)).filter(Boolean))] as string[];
    if (platforms.length) fields.platform = platforms.map(wiki);
    const series = game.collection?.name ?? game.franchises?.[0]?.name;
    const seriesReference = series ? this.seriesReference(series) : undefined;
    if (seriesReference) fields.series = [seriesReference];
    if (game.first_release_date) fields.released = new Date(game.first_release_date * 1000).toISOString().slice(0, 10);
    if (game.cover?.image_id) fields.cover = `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${game.cover.image_id}.jpg`;
    const preferredAlias = this.getSettings().aliasesInTraditionalChinese
      ? await this.traditionalChineseGameAlias(game.name)
      : game.name;
    fields.aliases = [preferredAlias];
    if (country) {
      const origin = await this.gameCountryOrigin(country);
      if (origin) fields.origin = origin;
    }
    await this.applyEmptyFields(file, fields, `Matched "${game.name}"`);
    if (this.getSettings().aliasesInTraditionalChinese) {
      await this.applyPreferredGameAlias(file, preferredAlias);
    }
  }

  private async applyPreferredGameAlias(file: TFile, alias: string): Promise<void> {
    let updated = false;
    await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
      const aliases = Array.isArray(frontmatter.aliases) ? frontmatter.aliases : [frontmatter.aliases];
      if (aliases.length === 1 && aliases[0] !== alias) {
        frontmatter.aliases = [alias];
        updated = true;
      }
    });
    if (updated) new Notice("Updated aliases to the preferred Traditional Chinese title.");
  }

  private async gameCountryOrigin(countryId: number): Promise<string | undefined> {
    const country = COUNTRY[countryId] ?? await this.countryFromIsoNumber(countryId);
    return country ? await this.createCountryOrigin(country) : undefined;
  }

  private async movieCountryOrigin(movie: TMDBMovieDetails): Promise<string | undefined> {
    if (!movie.originCountryCode) return undefined;
    const country = Object.values(COUNTRY).find((item) => item.code === movie.originCountryCode)
      ?? (movie.originCountryName ? { code: movie.originCountryCode, name: movie.originCountryName } : undefined);
    return country ? await this.createCountryOrigin(country) : undefined;
  }

  private seriesReference(series: string): string | undefined {
    const noteName = resolveSeriesNoteName(series, this.app.vault.getFiles()
      .filter((file) => file.extension === "md" && file.path.startsWith(`${SERIES_OPTIONS_FOLDER}/`))
      .map((file) => file.basename));
    return noteName ? wiki(noteName) : undefined;
  }

  private async createCountryOrigin(country: Country): Promise<string> {
    const countryNoteName = countryFlag(country.code) + " " + country.name;
    const countryNotePath = COUNTRY_OPTIONS_FOLDER + "/" + countryNoteName + ".md";
    if (!this.app.vault.getAbstractFileByPath(countryNotePath)) {
      await this.app.vault.create(countryNotePath, "");
    }
    return wiki(countryNoteName);
  }

  private async countryFromIsoNumber(countryId: number): Promise<Country | undefined> {
    if (!this.countries) {
      this.countries = requestUrl({
        url: "https://restcountries.com/v3.1/all?fields=cca2,ccn3,name",
        method: "GET"
      }).then((response) => (response.json as RestCountry[])
        .flatMap((country) => country.cca2 && country.ccn3 && country.name?.common
          ? [{ code: country.cca2, name: country.name.common, numericCode: country.ccn3 }]
          : [])
      ).catch((error) => {
        console.warn("Could not load country metadata.", error);
        return [];
      });
    }
    const numericCode = String(countryId).padStart(3, "0");
    return (await this.countries).find((country) => country.numericCode === numericCode);
  }

  /**
   * OpenCC changes Chinese characters but does not translate English titles.
   * Look up the game's localized title first, then preserve OpenCC as a useful
   * fallback for games whose source title is already Simplified Chinese.
   */
  private async traditionalChineseGameAlias(name: string): Promise<string> {
    try {
      const searchParams = new URLSearchParams({
        action: "wbsearchentities",
        search: name,
        language: "en",
        uselang: "en",
        format: "json",
        origin: "*"
      });
      const search = await requestUrl({
        url: `https://www.wikidata.org/w/api.php?${searchParams.toString()}`,
        method: "GET"
      });
      const candidates = (search.json as WikidataSearchResponse).search ?? [];
      const normalizedName = name.trim().toLocaleLowerCase();
      const match = candidates.find((candidate) => candidate.label?.trim().toLocaleLowerCase() === normalizedName);
      if (!match) return toTraditional(name);

      const entityParams = new URLSearchParams({
        action: "wbgetentities",
        ids: match.id,
        props: "labels",
        languages: "zh-hk|zh-tw|zh-hant|zh",
        format: "json",
        origin: "*"
      });
      const entity = await requestUrl({
        url: `https://www.wikidata.org/w/api.php?${entityParams.toString()}`,
        method: "GET"
      });
      const labels = (entity.json as WikidataEntityResponse).entities?.[match.id]?.labels;
      return preferredTraditionalChineseTitle(labels) ?? toTraditional(name);
    } catch (error) {
      console.warn(`Could not find a Traditional Chinese title for "${name}".`, error);
      return toTraditional(name);
    }
  }

  private platform(name: string): string | undefined {
    const value = name.toLowerCase();
    if (value.includes("android")) return "Android";
    if (value === "ios" || value.includes("iphone") || value.includes("ipad")) return "iOS";
    if (value.includes("nintendo switch")) return "Nintendo Switch";
    if (value.includes("playstation") || value === "psp" || value.includes("ps vita")) return "PlayStation";
    if (value.includes("windows")) return "Windows";
    return undefined;
  }

  private async fillAnime(file: TFile, title: string): Promise<void> {
    const notice = new Notice(`Searching AniList for "${title}"…`, 0);
    try {
      const response = await requestUrl({
        url: "https://graphql.anilist.co",
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          query: `query ($search: String) { Page(perPage: 10) { media(search: $search, type: ANIME, sort: SEARCH_MATCH) { id format seasonYear title { romaji english native } coverImage { large } } } }`,
          variables: { search: title }
        })
      });
      const anime = ((response.json as { data?: { Page?: { media?: Anime[] } }; errors?: { message: string }[] }).data?.Page?.media ?? []);
      notice.hide();
      if (!anime.length) return void new Notice(`No anime matching "${title}" was found on AniList.`);
      const label = (item: Anime) => item.title.english ?? item.title.romaji ?? item.title.native ?? String(item.id);
      const choose = (item: Anime) => void this.applyAnime(file, item.id, title);
      if (anime.length === 1 || !this.getSettings().alwaysAskWhenMultiple) choose(anime[0]);
      else new ChoiceModal(this.app, anime.map((item) => ({
        ...item,
        label: label(item),
        description: [item.format, item.seasonYear, item.title.native].filter(Boolean).join(" · "),
        coverUrl: item.coverImage?.large
      })), choose, "Choose the correct anime…").open();
    } catch (error) {
      notice.hide(); console.error(error); new Notice(`AniList query failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async applyAnime(file: TFile, id: number, searchTitle: string): Promise<void> {
    try {
      const response = await requestUrl({
        url: "https://graphql.anilist.co",
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          query: `query ($id: Int) { Media(id: $id, type: ANIME) { id episodes title { romaji english native } coverImage { large } startDate { year month day } countryOfOrigin synonyms studios { nodes { name isAnimationStudio } } } }`,
          variables: { id }
        })
      });
      const anime = (response.json as { data?: { Media?: Anime } }).data?.Media;
      if (!anime) throw new Error("AniList returned no details.");
      const fields: Record<string, unknown> = {};
      const studios = anime.studios?.nodes ?? [];
      const animationStudios = studios.filter((studio) => studio.isAnimationStudio);
      const studioNames = [...new Set((animationStudios.length ? animationStudios : studios).map((studio) => studio.name).filter(Boolean))];
      if (studioNames.length) fields.studio = studioNames.map(wiki);
      if (anime.countryOfOrigin && ANIME_COUNTRY[anime.countryOfOrigin]) fields.origin = ANIME_COUNTRY[anime.countryOfOrigin];
      if (anime.episodes) fields.episodes = anime.episodes;
      if (anime.startDate?.year) fields.released = `${anime.startDate.year}-${String(anime.startDate.month ?? 1).padStart(2, "0")}-${String(anime.startDate.day ?? 1).padStart(2, "0")}`;
      const bangumi = await this.findBangumiAnime([searchTitle, anime.title.english, anime.title.romaji, anime.title.native]);
      const bangumiCover = bangumi?.images?.large ?? bangumi?.images?.common ?? bangumi?.images?.medium;
      if (bangumiCover) fields.cover = bangumiCover.replace(/^http:/, "https:");
      else if (anime.coverImage?.large) fields.cover = anime.coverImage.large;
      const alias = anime.title.native ?? anime.title.romaji ?? anime.title.english;
      if (alias) {
        const chineseTitle = this.getSettings().aliasesInTraditionalChinese ? bangumi?.name_cn?.trim() : undefined;
        fields.aliases = [chineseTitle ?? (this.getSettings().aliasesInTraditionalChinese ? toTraditional(alias) : alias)];
      }
      await this.applyEmptyFields(file, fields, `Matched "${anime.title.english ?? anime.title.romaji ?? anime.title.native ?? id}"`);
    } catch (error) {
      console.error(error); new Notice(`Could not load anime details: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async findBangumiAnime(titles: Array<string | undefined>): Promise<BangumiAnime | undefined> {
    for (const title of titles) {
      if (!title?.trim()) continue;
      try {
        const response = await requestUrl({
          url: "https://api.bgm.tv/v0/search/subjects",
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keyword: title, filter: { type: [2] }, limit: 10 })
        });
        const subjects = (response.json as { data?: BangumiAnime[] }).data ?? [];
        const normalizedTitles = titles
          .filter((candidate): candidate is string => Boolean(candidate?.trim()))
          .map(normalizedTitle);
        const match = subjects
          .map((subject) => ({
            subject,
            score: Math.max(...[subject.name, subject.name_cn].flatMap((candidate) => {
              if (!candidate?.trim()) return [0];
              const normalizedCandidate = normalizedTitle(candidate);
              return normalizedTitles.map((expected) => normalizedCandidate === expected ? 100 : normalizedCandidate.includes(expected) || expected.includes(normalizedCandidate) ? 10 : 0);
            }))
          }))
          .sort((left, right) => right.score - left.score)[0]?.subject;
        if (!match) continue;
        try {
          const details = await requestUrl({
            url: `https://api.bgm.tv/v0/subjects/${match.id}`,
            method: "GET"
          });
          const subject = details.json as BangumiAnime;
          if (subject?.id) return this.normalizeBangumiAnime(subject);
        } catch (error) {
          console.warn(`Could not load Bangumi details for "${title}".`, error);
        }
        return this.normalizeBangumiAnime(match);
      } catch (error) {
        console.warn(`Could not find Bangumi metadata for "${title}".`, error);
      }
    }
    return undefined;
  }

  private normalizeBangumiAnime(subject: BangumiAnime): BangumiAnime {
    return {
      ...subject,
      name_cn: subject.name_cn ? toTraditional(subject.name_cn.trim()) : undefined
    };
  }

  private async applyEmptyFields(file: TFile, fields: Record<string, unknown>, prefix: string): Promise<void> {
    const filled: string[] = [];
    await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
      Object.entries(fields).forEach(([key, value]) => {
        if (value !== undefined && isEmpty(frontmatter[key])) { frontmatter[key] = value; filled.push(key); }
      });
    });
    new Notice(filled.length ? `${prefix}: filled ${filled.join(", ")}.` : `${prefix}, but no blank fields needed filling.`);
  }
}
