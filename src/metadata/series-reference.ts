export const SERIES_OPTIONS_FOLDER = "☁️ Infras/Options/Series";

function normalizedSeriesName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\b(?:collection|series|franchise)\b/giu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Finds the existing Series note whose normalized basename matches a provider value. */
export function resolveSeriesNoteName(series: string, noteNames: Iterable<string>): string | undefined {
  const target = normalizedSeriesName(series);
  if (!target) return undefined;
  for (const noteName of noteNames) {
    if (normalizedSeriesName(noteName) === target) return noteName;
  }
  return undefined;
}
