import { App, MarkdownView, TFile } from "obsidian";

export function extractLinkPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let path = value.trim().replace(/^!/, "");
  const wikiLink = path.match(/^\[\[(.+?)\]\]$/);
  if (wikiLink) path = wikiLink[1];
  if (path.includes("|")) path = path.split("|", 1)[0];
  const markdownLink = path.match(/^!?\[.*?\]\((.+?)\)$/);
  if (markdownLink) path = markdownLink[1];
  return path.trim() || null;
}

export function resolveNote(app: App, linkPath: string, sourcePath = ""): TFile | null {
  const activePath = sourcePath || app.workspace.getActiveViewOfType(MarkdownView)?.file?.path || "";
  const file = app.metadataCache.getFirstLinkpathDest(linkPath, activePath)
    ?? app.metadataCache.getFirstLinkpathDest(linkPath, "");
  return file instanceof TFile && file.extension === "md" ? file : null;
}
