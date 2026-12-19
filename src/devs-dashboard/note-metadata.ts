export const SEARCHABLE_FIELDS = ["category", "aliases", "tags", "related"] as const;

export function devSearchMatcher(query: string): (searchable: string) => boolean {
  const alternatives = query.toLocaleLowerCase().split(/[,，]/)
    .map(group => group.trim().split(/\s+/).filter(Boolean))
    .filter(terms => terms.length);
  return searchable => !alternatives.length || alternatives.some(terms => terms.every(term => searchable.includes(term)));
}

export function metadataValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((item): item is string => typeof item === "string" && !!item.trim());
}

export function metadataEntries(value: unknown, property: "category" | "related"): unknown[] {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value === "string") return metadataValues(value);
  throw new Error(`This note's ${property} property uses an unsupported format.`);
}

export function addRelatedNote(
  properties: Record<string, unknown>, link: string, linksToSameFile: (entry: string) => boolean
): void {
  const entries = metadataEntries(properties.related, "related");
  if (metadataValues(entries).some(entry => entry.trim() === link || linksToSameFile(entry))) return;
  properties.related = [...entries, link];
}
