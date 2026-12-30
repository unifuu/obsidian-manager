export interface RatedCharacter {
  name: string;
  rating: string[];
}

export function characterRatingValue(ratings: string[]): number | undefined {
  for (const rating of ratings) {
    const numeric = rating.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)(?:[^\d.]|$)/);
    if (numeric) return Number(numeric[1]);
    const stars = (rating.match(/[⭐★]/gu) ?? []).length;
    if (stars) return stars;
  }
  return undefined;
}

export function compareCharacterRatings(a: RatedCharacter, b: RatedCharacter): number {
  const ratingA = characterRatingValue(a.rating);
  const ratingB = characterRatingValue(b.rating);
  if (ratingA === undefined && ratingB !== undefined) return 1;
  if (ratingA !== undefined && ratingB === undefined) return -1;
  return (ratingB ?? 0) - (ratingA ?? 0)
    || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}
