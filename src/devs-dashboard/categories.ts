import { metadataEntries, metadataValues } from "./note-metadata";

export const FEATURED_CATEGORIES = ["System Design", "AI", "Projects"] as const;

export function linkLabel(value: string): string {
  return value.trim().replace(/^\[\[([^\]]+)\]\]$/, (_, link: string) => {
    const [path, alias] = link.split("|");
    return alias || path.split("/").at(-1) || path;
  }).replace(/^\[([^\]]+)\]\([^)]+\)$/, "$1").trim();
}

export function noteCategories(value: unknown, folders: string[]): string[] {
  const categories = metadataValues(value).map(linkLabel).filter(Boolean);
  if (categories.length) return categories;
  return [folderCategory(folders) ?? "Uncategorized"];
}

function folderCategory(folders: string[]): string | undefined {
  return folders.find(part => part.toLowerCase() === "system design") ?? folders[0];
}

export function categoryKey(label: string): string {
  return label.toLocaleLowerCase();
}

export function addNoteCategory(properties: Record<string, unknown>, folders: string[], destination: string): void {
  const value = properties.category;
  const target = categoryKey(linkLabel(destination));
  if (!target) throw new Error("Choose a category.");
  if (noteCategories(value, folders).some(label => categoryKey(label) === target)) return;

  const entries = metadataEntries(value, "category");
  const inferred = metadataValues(value).some(entry => linkLabel(entry)) ? undefined : folderCategory(folders);
  properties.category = inferred ? [...entries, inferred, destination] : [...entries, destination];
}

export function moveNoteCategory(
  properties: Record<string, unknown>, folders: string[], source: string, destination: string
): void {
  const value = properties.category;
  const target = categoryKey(linkLabel(destination));
  if (!target || target === source) throw new Error("Choose a different category.");
  if (!noteCategories(value, folders).some(label => categoryKey(label) === source)) {
    throw new Error("The source category changed. Close this dialog and try again.");
  }
  const entries = metadataEntries(value, "category");
  const keyOf = (entry: unknown) => typeof entry === "string" ? categoryKey(linkLabel(entry)) : "";
  const next: unknown[] = [];
  let insertTarget = !entries.some(entry => keyOf(entry) === target);
  for (const entry of entries) {
    if (keyOf(entry) !== source) {
      next.push(entry);
    } else if (insertTarget) {
      next.push(destination);
      insertTarget = false;
    }
  }
  if (insertTarget) next.push(destination);
  properties.category = typeof value === "string" ? next[0] : next;
}
