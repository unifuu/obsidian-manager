import { App, TFile } from "obsidian";
import { FolderColorRule, folderEmojiPrefix } from "./folder-colors";
import { linkedActivityNote } from "./timeline-cover";

function appendMixedText(parent: HTMLElement, text: string, tag: "span" | "strong"): void {
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]+/gu;
  let offset = 0;
  for (const match of text.matchAll(cjk)) {
    const index = match.index!;
    if (index > offset) parent.createEl(tag, { text: text.slice(offset, index) });
    parent.createEl(tag, { cls: "manager-timeline-cjk", text: match[0] });
    offset = index + match[0].length;
  }
  if (offset < text.length) parent.createEl(tag, { text: text.slice(offset) });
}

function appendTitleLine(parent: HTMLElement, text: string): void {
  let offset = 0;
  for (const match of text.matchAll(/\*\*(?!\s)(\S(?:.*?\S)?)\*\*/g)) {
    const index = match.index!;
    if (index > offset) appendMixedText(parent, text.slice(offset, index), "span");
    appendMixedText(parent, match[1], "strong");
    offset = index + match[0].length;
  }
  if (offset < text.length) appendMixedText(parent, text.slice(offset), "span");
}

function appendTitleText(parent: HTMLElement, text: string): void {
  text.split(/\r\n?|\n/).forEach((line, index) => {
    if (index) parent.createEl("br");
    appendTitleLine(parent, line);
  });
}

/** Render inline wikilinks without changing the editable Markdown title. */
export function renderTimelineTitle(
  app: App, content: HTMLElement, title: string, path: string, sourcePath: string, rules: readonly FolderColorRule[] = []
): void {
  let offset = 0;
  for (const match of title.matchAll(/\[\[([^\[\]\r\n]+)\]\]/g)) {
    const [rawTarget, ...alias] = match[1].split("|");
    const target = rawTarget.trim();
    if (!target) continue;
    const index = match.index!;
    if (index > offset) appendTitleText(content, title.slice(offset, index));
    const label = alias.join("|").trim() || target;
    const note = rules.length ? linkedActivityNote(app, target, sourcePath) : null;
    const prefix = note ? folderEmojiPrefix(note.path, label, rules) : "";
    const link = content.createEl("a", {
      cls: "manager-timeline-link internal-link",
      attr: { href: target, "data-href": target, title: target }
    });
    if (prefix) link.createSpan({ text: prefix });
    appendMixedText(link, label, "span");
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
    const prefix = file.extension === "md" ? folderEmojiPrefix(file.path, title, rules) : "";
    if (prefix) link.createSpan({ text: prefix });
    appendTitleText(link, title);
    link.onclick = event => { event.preventDefault(); void app.workspace.getLeaf(true).openFile(file); };
  } else {
    appendTitleText(content, title);
  }
}
