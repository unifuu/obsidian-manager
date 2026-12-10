export interface FolderColorRule {
  folder: string;
  color: string;
}

export interface TimelineColorOptions {
  folder: string;
  rules: readonly FolderColorRule[];
}

export function normalizeColorFolder(value: string): string {
  const parts = value.trim().split(/[/\\]/).filter(Boolean);
  return parts.some(part => part === "." || part === "..") ? "" : parts.join("/");
}

export function normalizeFolderColorRules(input: unknown): FolderColorRule[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap(rule => typeof rule?.folder === "string" && typeof rule?.color === "string"
    ? [{ folder: normalizeColorFolder(rule.folder), color: rule.color.trim() }]
    : []);
}

/** Give the closest configured ancestor first priority. */
export function folderColorChoices(notePath: string, rules: readonly FolderColorRule[]): string[] {
  return rules.filter(rule => rule.folder && rule.color && notePath.startsWith(`${rule.folder}/`))
    .sort((a, b) => b.folder.length - a.folder.length)
    .map(rule => rule.color);
}
