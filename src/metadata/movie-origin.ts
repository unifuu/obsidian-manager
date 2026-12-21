export type MovieOriginCountry = {
  code: string;
  name: string;
};

export function normalizeMovieOriginCountry(country: MovieOriginCountry): MovieOriginCountry {
  return country.code === "SU" ? { code: "RU", name: "Russia" } : country;
}
