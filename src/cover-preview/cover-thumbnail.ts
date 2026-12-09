import { App, TFile } from "obsidian";
import { extractLinkPath } from "../shared/note-links";

export function noteCoverUrl(app: App, note: TFile, field: string): string | null {
  const raw = app.metadataCache.getFileCache(note)?.frontmatter?.[field];
  const path = extractLinkPath(raw);
  if (!path) return null;
  if (/^(https?:|data:image\/)/i.test(path)) return path;
  const file = app.metadataCache.getFirstLinkpathDest(path, note.path);
  return file instanceof TFile ? app.vault.getResourcePath(file) : null;
}

export function addCoverThumbnail(row: HTMLElement, url: string | null): void {
  if (!url) return;
  const cover = row.ownerDocument.createElement("img");
  cover.className = "manager-link-thumbnail";
  cover.alt = "";
  cover.decoding = "async";
  cover.addEventListener("error", () => cover.remove(), { once: true });
  cover.src = url;
  row.prepend(cover);
}
