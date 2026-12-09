import { App, TFile } from "obsidian";
import { noteCoverUrl } from "../cover-preview/cover-thumbnail";

function activityNote(app: App, title: string, path: string, sourcePath: string): TFile | null {
  const direct = path ? app.vault.getAbstractFileByPath(path) : null;
  if (direct instanceof TFile && direct.extension === "md") return direct;
  for (const match of title.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const target = match[1].split("|")[0].split("#")[0].trim();
    if (!target) continue;
    const note = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
    if (note instanceof TFile && note.extension === "md") return note;
  }
  return null;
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

function colorNoteCode(app: App, value: string, sourcePath: string): string | null {
  const choice = colorChoice(value);
  if (!choice) return null;
  const colorPath = choice.includes("/") ? choice : "Colors/" + choice;
  const note = app.metadataCache.getFirstLinkpathDest(colorPath, sourcePath)
    ?? app.metadataCache.getFirstLinkpathDest(choice, sourcePath);
  return note instanceof TFile && note.extension === "md"
    ? validCssColor(app.metadataCache.getFileCache(note)?.frontmatter?.code)
    : null;
}

/** Resolve a linked note's direct color or a Colors-note choice to a valid CSS color. */
export function timelineNoteColor(app: App, title: string, path: string, sourcePath: string): string | null {
  const note = activityNote(app, title, path, sourcePath);
  if (!note) return null;
  const raw = app.metadataCache.getFileCache(note)?.frontmatter?.color;
  const choices = Array.isArray(raw) ? raw : [raw];
  for (const choice of choices) if (typeof choice === "string") {
    const code = colorNoteCode(app, choice, sourcePath);
    if (code) return code;
  }
  for (const choice of choices) {
    const color = validCssColor(choice);
    if (color) return color;
  }
  return null;
}
