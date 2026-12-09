import { App, TFile } from "obsidian";
import { resolveNote } from "../shared/note-links";

/** Link the leading activity word while keeping the label the user typed. */
export function linkLogActivityTitle(app: App, title: string, sourcePath: string): string {
  const prefix = /^([ \t]*)(play)(?=[ \t]+\S)/i.exec(title);
  if (!prefix) return title;

  const note = resolveNote(app, "Playing", sourcePath);
  if (!note || note.basename.toLowerCase() !== "playing") return title;

  const target = app.metadataCache.fileToLinktext(note, sourcePath, true);
  if (!target || /[\[\]#|\r\n]/.test(target)) return title;
  return `${prefix[1]}[[${target}|${prefix[2]}]]${title.slice(prefix[0].length)}`;
}

function appendTitleText(parent: HTMLElement, text: string): void {
  let offset = 0;
  for (const match of text.matchAll(/\*\*(?!\s)(\S(?:.*?\S)?)\*\*/g)) {
    const index = match.index!;
    if (index > offset) parent.createSpan({ text: text.slice(offset, index) });
    parent.createEl("strong", { text: match[1] });
    offset = index + match[0].length;
  }
  if (offset < text.length) parent.createSpan({ text: text.slice(offset) });
}

/** Render inline wikilinks without changing the editable Markdown title. */
export function renderTimelineTitle(app: App, content: HTMLElement, title: string, path: string, sourcePath: string): void {
  let offset = 0;
  for (const match of title.matchAll(/\[\[([^\[\]\r\n]+)\]\]/g)) {
    const [rawTarget, ...alias] = match[1].split("|");
    const target = rawTarget.trim();
    if (!target) continue;
    const index = match.index!;
    if (index > offset) appendTitleText(content, title.slice(offset, index));
    const link = content.createEl("a", {
      cls: "manager-timeline-link internal-link",
      text: alias.join("|").trim() || target,
      attr: { href: target, "data-href": target, title: target }
    });
    link.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      void app.workspace.openLinkText(target, sourcePath, true);
    };
    offset = index + match[0].length;
  }
  if (offset) {
    if (offset < title.length) appendTitleText(content, title.slice(offset));
    return;
  }

  const file = path ? app.vault.getAbstractFileByPath(path) : null;
  if (file instanceof TFile) {
    const link = content.createEl("a", { cls: "manager-timeline-link", attr: { title: path, href: "#" } });
    appendTitleText(link, title);
    link.onclick = event => { event.preventDefault(); void app.workspace.getLeaf(true).openFile(file); };
  } else {
    appendTitleText(content, title);
  }
}
