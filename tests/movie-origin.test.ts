import { normalizeMovieOriginCountry } from "../src/movie-origin";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

const sovietOrigin = normalizeMovieOriginCountry({ code: "SU", name: "Soviet Union" });
assertEqual(sovietOrigin.code, "RU", "Soviet Union should use Russia's country code");
assertEqual(sovietOrigin.name, "Russia", "Soviet Union should use Russia's country name");

const japaneseOrigin = normalizeMovieOriginCountry({ code: "JP", name: "Japan" });
assertEqual(japaneseOrigin.code, "JP", "Current country codes should remain unchanged");
assertEqual(japaneseOrigin.name, "Japan", "Current country names should remain unchanged");

console.log("Movie origin tests passed.");
