export const EDITABLE_FIELDS = ["category", "aliases", "tags", "related"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export function metadataValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((item): item is string => typeof item === "string" && !!item.trim());
}

export function applyMetadataEdits(
  properties: Record<string, unknown>,
  original: Record<EditableField, unknown>,
  edits: Partial<Record<EditableField, string[]>>
): void {
  for (const field of EDITABLE_FIELDS) {
    if (edits[field] && JSON.stringify(properties[field]) !== JSON.stringify(original[field])) {
      throw new Error("A field changed while you were editing. Reset the form to load the latest values.");
    }
  }
  for (const field of EDITABLE_FIELDS) {
    if (edits[field]) properties[field] = edits[field];
  }
}
