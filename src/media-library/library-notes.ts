import { App, normalizePath, TFile, TFolder } from "obsidian";
import { Frontmatter, isMediaNote, MediaKind } from "./matching";

export type MediaFolderSetting = (kind: MediaKind) => string;

export const CATEGORIES = {
  game: { label: "Games", singular: "game", icon: "gamepad-2", active: "Playing", defaultFolder: "Games", alternatives: [] },
  movie: { label: "Movies", singular: "movie", icon: "film", active: "Watching", defaultFolder: "Movies", alternatives: ["🎬 Movies"] },
  anime: { label: "Anime", singular: "anime", icon: "tv", active: "Watching", defaultFolder: "Animes", alternatives: ["📺 Animes", "Anime", "📺 Anime"] },
  book: { label: "Books", singular: "book", icon: "book-open", active: "Reading", defaultFolder: "Books", alternatives: ["📚 Books"] }
} as const;

function sectionFolder(app: App, rawFolder: string): TFolder | null {
  if (!rawFolder.trim() || rawFolder.split(/[\\/]/).includes("..")) return null;
  const folder = app.vault.getAbstractFileByPath(normalizePath(rawFolder.trim()));
  return folder instanceof TFolder && !folder.isRoot() ? folder : null;
}

export function mediaFolderPaths(kind: MediaKind, getFolder: MediaFolderSetting): string[] {
  const configured = getFolder(kind).trim();
  if (!configured || configured.split(/[\\/]/).includes("..")) return [];
  const path = normalizePath(configured);
  if (path === "." || path === "/") return [];
  const category = CATEGORIES[kind];
  return configured === category.defaultFolder ? [path, ...category.alternatives] : [path];
}

export function* mediaNotes(app: App, getFolder: MediaFolderSetting, kinds: readonly MediaKind[], missingFolders?: Set<MediaKind>) {
  const seen = new Set<string>();
  function* visit(folder: TFolder, kind: MediaKind): Generator<{ kind: MediaKind; file: TFile; properties: Frontmatter }> {
    for (const child of folder.children) {
      if (child instanceof TFolder) {
        yield* visit(child, kind);
      } else if (child instanceof TFile && child.extension === "md" && !seen.has(child.path)) {
        const properties = app.metadataCache.getFileCache(child)?.frontmatter ?? {};
        if (!isMediaNote(properties, kind)) continue;
        seen.add(child.path);
        yield { kind, file: child, properties };
      }
    }
  }
  for (const kind of kinds) {
    const folder = mediaFolderPaths(kind, getFolder).map(path => sectionFolder(app, path)).find(candidate => candidate !== null);
    if (folder) yield* visit(folder, kind);
    else missingFolders?.add(kind);
  }
}

export function coverUrl(app: App, file: TFile, value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return null;
  let path = first.trim().replace(/^!/, "");
  const wiki = path.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
  const markdown = path.match(/^\[[^\]]*\]\(([^)]+)\)$/);
  path = wiki?.[1] ?? markdown?.[1] ?? path;
  if (/^https?:\/\//i.test(path) || /^data:image\//i.test(path)) return path;
  if (/^[a-z]+:/i.test(path)) return null;
  const target = app.metadataCache.getFirstLinkpathDest(path, file.path);
  return target instanceof TFile ? app.vault.getResourcePath(target) : null;
}
