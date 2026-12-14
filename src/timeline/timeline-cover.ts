import { App, TFile } from "obsidian";
import { noteCoverUrl } from "../cover-preview/cover-thumbnail";
import { wikiLinkContents } from "./related-note-matches";
import { FolderColorRule, folderColorChoices } from "./folder-colors";

export function linkedActivityNote(app: App, link: string, sourcePath: string): TFile | null {
  const target = link.split(/[|#]/, 1)[0].trim();
  if (!target) return null;
  const note = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
  return note instanceof TFile && note.extension === "md" ? note : null;
}

function activityNote(app: App, title: string, path: string, sourcePath: string): TFile | null {
  const direct = path ? app.vault.getAbstractFileByPath(path) : null;
  if (direct instanceof TFile && direct.extension === "md") return direct;
  for (const link of wikiLinkContents(title)) {
    const note = linkedActivityNote(app, link, sourcePath);
    if (note) return note;
  }
  return null;
}

export function timelineActivityNotePath(
  app: App, title: string, path: string, sourcePath: string, relatedNotes: readonly string[]
): string | null {
  let note = activityNote(app, title, path, sourcePath);
  for (const link of relatedNotes) {
    if (note) break;
    note = linkedActivityNote(app, link, sourcePath);
  }
  return note?.path ?? null;
}

/** Resolve explicit activity notes and embedded wikilinks relative to the monthly note. */
export function timelineCoverUrl(app: App, title: string, path: string, sourcePath: string, field: string): string | null {
  const note = activityNote(app, title, path, sourcePath);
  return note ? noteCoverUrl(app, note, field) : null;
}

function validCssColor(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const color = value.trim();
  return typeof CSS === "undefined" || CSS.supports("color", color) ? color : null;
}

function colorChoice(value: string): string {
  const link = value.trim().match(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/);
  return (link?.[1] ?? value).split("#")[0].trim();
}

function colorNoteCode(app: App, value: string, sourcePath: string, colorsFolder: string): string | null {
  const choice = colorChoice(value);
  if (!choice) return null;
  const filename = /\.md$/i.test(choice) ? choice : `${choice}.md`;
  const inFolder = colorsFolder ? app.vault.getAbstractFileByPath(`${colorsFolder}/${filename}`) : null;
  const note = inFolder instanceof TFile ? inFolder : app.metadataCache.getFirstLinkpathDest(choice, sourcePath);
  return note instanceof TFile && note.extension === "md"
    ? validCssColor(app.metadataCache.getFileCache(note)?.frontmatter?.code)
    : null;
}

export function resolveNoteColor(app: App, note: TFile | null, sourcePath: string, folderColors: readonly FolderColorRule[], colorsFolder: string): string | null {
  if (!note) return null;
  const raw = app.metadataCache.getFileCache(note)?.frontmatter?.color;
  const choices = Array.isArray(raw) ? raw : [raw];
  for (const choice of choices) if (typeof choice === "string") {
    const code = colorNoteCode(app, choice, sourcePath, colorsFolder);
    if (code) return code;
  }
  for (const choice of choices) {
    const color = validCssColor(choice);
    if (color) return color;
  }
  for (const choice of folderColorChoices(note.path, folderColors)) {
    const color = colorNoteCode(app, choice, sourcePath, colorsFolder) ?? validCssColor(choice);
    if (color) return color;
  }
  return null;
}

/** Prefer the activity's primary note, then try attached notes in their saved order. */
export function timelineNoteColor(
  app: App, title: string, path: string, sourcePath: string, relatedNotes: readonly string[] = [],
  folderColors: readonly FolderColorRule[] = [], colorsFolder = ""
): string | null {
  const primaryColor = resolveNoteColor(app, activityNote(app, title, path, sourcePath), sourcePath, folderColors, colorsFolder);
  if (primaryColor) return primaryColor;
  for (const link of relatedNotes) {
    const color = resolveNoteColor(app, linkedActivityNote(app, link, sourcePath), sourcePath, folderColors, colorsFolder);
    if (color) return color;
  }
  return null;
}
