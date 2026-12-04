import { requestUrl } from "obsidian";
import { Converter } from "opencc-js";

const TMDB_API_URL = "https://api.themoviedb.org/3";
const TMDB_POSTER_URL = "https://image.tmdb.org/t/p/w780";
const TMDB_THUMBNAIL_URL = "https://image.tmdb.org/t/p/w185";
const toTraditional = Converter({ from: "cn", to: "t" });

export interface TMDBMovieCandidate {
  id: number;
  label: string;
  description?: string;
  coverUrl?: string;
}

export interface TMDBMovieDetails {
  originCountryCode?: string;
  originCountryName?: string;
  directors?: string[];
  series?: string;
  released?: string;
  cover?: string;
  aliases?: string[];
}

interface TMDBSearchResult {
  id: number;
  title?: string;
  original_title?: string;
  release_date?: string;
  poster_path?: string;
}

interface TMDBMovieResponse {
  belongs_to_collection?: { name?: string } | null;
  origin_country?: string[];
  production_countries?: { iso_3166_1?: string; name?: string }[];
  release_date?: string;
  poster_path?: string;
}

interface TMDBTranslation {
  iso_3166_1?: string;
  iso_639_1?: string;
  data?: { title?: string };
}

interface TMDBCreditsResponse {
  crew?: { name?: string; job?: string }[];
}

export class TMDBClient {
  constructor(private getApiKey: () => string) {}

  async searchMovies(title: string): Promise<TMDBMovieCandidate[]> {
    const response = await this.get<{ results?: TMDBSearchResult[] }>("/search/movie", {
      query: title,
      include_adult: "false"
    });
    return (response.results ?? []).flatMap((movie): TMDBMovieCandidate[] => {
      const label = movie.title?.trim() || movie.original_title?.trim();
      if (!label) return [];
      return [{
        id: movie.id,
        label,
        description: [movie.release_date?.slice(0, 4), movie.original_title !== label ? movie.original_title : undefined]
          .filter(Boolean)
          .join(" · ") || undefined,
        coverUrl: movie.poster_path ? `${TMDB_THUMBNAIL_URL}${movie.poster_path}` : undefined
      }];
    });
  }

  async getMovieDetails(id: number): Promise<TMDBMovieDetails> {
    const [movie, translations, credits] = await Promise.all([
      this.get<TMDBMovieResponse>(`/movie/${id}`),
      this.get<{ translations?: TMDBTranslation[] }>(`/movie/${id}/translations`),
      this.get<TMDBCreditsResponse>(`/movie/${id}/credits`)
    ]);
    const originCountryCode = movie.origin_country?.[0] ?? movie.production_countries?.[0]?.iso_3166_1;
    const originCountryName = movie.production_countries?.find((country) => country.iso_3166_1 === originCountryCode)?.name;
    const alias = pickTraditionalChineseTitle(translations.translations ?? []);
    return {
      originCountryCode,
      originCountryName,
      directors: [...new Set((credits.crew ?? [])
        .filter((member) => member.job === "Director")
        .map((member) => member.name?.trim())
        .filter((name): name is string => Boolean(name)))],
      series: movie.belongs_to_collection?.name?.trim() || undefined,
      released: movie.release_date || undefined,
      cover: movie.poster_path ? `${TMDB_POSTER_URL}${movie.poster_path}` : undefined,
      aliases: alias ? [alias] : undefined
    };
  }

  private async get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const apiKey = this.getApiKey();
    if (!apiKey) throw new Error("Configure the TMDB API key in Obsidian Manager settings first.");
    const query = new URLSearchParams({ api_key: apiKey, ...params });
    const response = await requestUrl({ url: `${TMDB_API_URL}${path}?${query.toString()}`, method: "GET" });
    return response.json as T;
  }
}

function pickTraditionalChineseTitle(translations: TMDBTranslation[]): string | undefined {
  const titleFor = (country: string): string | undefined => translations.find((translation) =>
    translation.iso_639_1 === "zh" && translation.iso_3166_1 === country
  )?.data?.title?.trim();
  const traditional = titleFor("HK") ?? titleFor("TW") ?? titleFor("SG");
  if (traditional) return normalizeColon(traditional);
  const simplified = titleFor("CN");
  return simplified ? normalizeColon(toTraditional(simplified)) : undefined;
}

function normalizeColon(value: string): string {
  return value.replace(/：/g, ":");
}
