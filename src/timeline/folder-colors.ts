export interface FolderColorRule {
  folder: string;
  color: string;
  emoji?: string;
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
  return input.flatMap(rule => typeof rule?.folder === "string" && (typeof rule.color === "string" || typeof rule.emoji === "string")
    ? [{
      folder: normalizeColorFolder(rule.folder),
      color: typeof rule.color === "string" ? rule.color.trim() : "",
      ...(typeof rule.emoji === "string" ? { emoji: rule.emoji.trim() } : {})
    }]
    : []);
}

/** Give the closest configured ancestor first priority. */
function matchingFolderRules(notePath: string, rules: readonly FolderColorRule[]): FolderColorRule[] {
  return rules.filter(rule => rule.folder && notePath.startsWith(`${rule.folder}/`))
    .sort((a, b) => b.folder.length - a.folder.length);
}

export function folderColorChoices(notePath: string, rules: readonly FolderColorRule[]): string[] {
  return matchingFolderRules(notePath, rules).map(rule => rule.color).filter(Boolean);
}

const filenameEmoji = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[#*0-9]\uFE0F?\u20E3/u;

export function folderEmojiPrefix(notePath: string, label: string, rules: readonly FolderColorRule[]): string {
  const filename = notePath.slice(notePath.lastIndexOf("/") + 1);
  if (filenameEmoji.test(filename)) return "";
  const emoji = matchingFolderRules(notePath, rules).find(rule => rule.emoji)?.emoji;
  return emoji && !label.trimStart().startsWith(emoji) ? `${emoji}\u00a0` : "";
}
