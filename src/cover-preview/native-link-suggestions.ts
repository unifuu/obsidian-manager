import { Plugin, TFile } from "obsidian";
import { addCoverThumbnail, noteCoverUrl } from "./cover-thumbnail";

const POPUP = ".suggestion-container";
const ROW = ".suggestion-item";

// Decorate Obsidian's own suggestions without overriding their search,
// selection, alias insertion or keyboard behavior.
export function registerNativeLinkThumbnails(plugin: Plugin, getCoverField: () => string): void {
  const { app } = plugin;
  const decorated = new Map<HTMLElement, string>();
  let frame = 0;

  const clearRow = (row: HTMLElement) => {
    row.querySelector(":scope > .manager-link-thumbnail")?.remove();
    row.classList.remove("manager-native-link-suggestion");
    decorated.delete(row);
  };
  const linkContext = () => {
    const focus = document.activeElement;
    if (focus instanceof HTMLInputElement || focus instanceof HTMLTextAreaElement) {
      const before = focus.value.slice(0, focus.selectionStart ?? focus.value.length);
      return /\[\[[^\[\]\n#|]*$/.test(before);
    }
    const editor = app.workspace.activeEditor?.editor;
    if (!editor || !focus?.closest(".cm-editor")) return false;
    const cursor = editor.getCursor();
    return /\[\[[^\[\]\n#|]*$/.test(editor.getLine(cursor.line).slice(0, cursor.ch));
  };

  const refresh = () => {
    frame = 0;
    for (const row of decorated.keys()) if (!row.isConnected) decorated.delete(row);
    if (!linkContext()) {
      for (const row of decorated.keys()) clearRow(row);
      return;
    }
    const source = app.workspace.getActiveFile()?.path ?? "";
    for (const popup of Array.from(document.querySelectorAll<HTMLElement>(POPUP))) {
      if (popup.closest(".modal-container") || !popup.getClientRects().length) continue;
      for (const row of Array.from(popup.querySelectorAll<HTMLElement>(ROW))) {
        const title = row.querySelector(".suggestion-title")?.textContent?.trim();
        const folder = row.querySelector(".suggestion-note")?.textContent?.trim();
        const signature = JSON.stringify([title, folder, source, getCoverField()]);
        if (decorated.get(row) === signature) continue;
        clearRow(row);
        if (!title) continue;
        const filename = title.endsWith(".md") ? title : title + ".md";
        const path = folder ? folder.replace(/\/$/, "") + "/" + filename : filename;
        const exact = app.vault.getAbstractFileByPath(path);
        const note = exact instanceof TFile ? exact :
          app.metadataCache.getFirstLinkpathDest(folder ? path : title, source);
        decorated.set(row, signature);
        if (!(note instanceof TFile) || note.extension !== "md") continue;
        const cover = noteCoverUrl(app, note, getCoverField());
        if (!cover) continue;
        row.classList.add("manager-native-link-suggestion");
        addCoverThumbnail(row, cover);
      }
    }
  };

  const schedule = () => { if (!frame) frame = window.requestAnimationFrame(refresh); };
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      return target?.closest(POPUP) || [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)].some(node =>
        node instanceof Element && (node.matches(POPUP) || node.querySelector(POPUP)));
    })) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  plugin.registerDomEvent(document, "input", schedule);
  plugin.registerDomEvent(document, "focusin", schedule);
  plugin.registerDomEvent(document, "keyup", schedule);
  plugin.register(() => {
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    for (const row of decorated.keys()) clearRow(row);
  });
}
