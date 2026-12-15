import { metadataValues } from "./note-metadata";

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
  const folder = folders.find(part => part.toLowerCase() === "system design") ?? folders[0];
  return [folder ?? "Uncategorized"];
}

export function categoryKey(label: string): string {
  return label.toLocaleLowerCase();
}
