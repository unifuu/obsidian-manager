import { StateEffect } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { App, editorInfoField, editorLivePreviewField, MarkdownRenderChild, MetadataCache, parseLinktext, Plugin } from "obsidian";

function linkEmoji(cache: MetadataCache, link: string, sourcePath: string, label: string): string | null {
  if (/^(?:[\w+.-]+:|\/\/)/.test(link)) return null;
  const { path } = parseLinktext(link);
  let file = path ? cache.getFirstLinkpathDest(path, sourcePath) : null;
  if (!file && /%[\da-f]{2}/i.test(path)) {
    try {
      file = cache.getFirstLinkpathDest(decodeURIComponent(path), sourcePath);
    } catch {
      return null;
    }
  }
  const notePath = path ? (file?.extension === "md" ? file.path : null) : sourcePath;
  const value: unknown = notePath ? cache.getCache(notePath)?.frontmatter?.emoji : undefined;
  const emoji = typeof value === "string" ? value.trim() : "";
  const text = label.trimStart();
  const alreadyPrefixed = text.startsWith(emoji) && /^(?:\s|$)/.test(text.slice(emoji.length));
  return emoji && !alreadyPrefixed ? emoji : null;
}

class EmojiWidget extends WidgetType {
  constructor(
    readonly emoji: string,
    private readonly target: string,
    private readonly sourcePath: string,
    private readonly label: string,
    private readonly workspace: App["workspace"]
  ) { super(); }

  eq(other: EmojiWidget): boolean {
    return this.emoji === other.emoji && this.target === other.target
      && this.sourcePath === other.sourcePath && this.label === other.label;
  }

  toDOM(view: EditorView): HTMLElement {
    const link = view.dom.ownerDocument.createElement("a");
    link.className = "internal-link obsidian-eve-note-link-emoji";
    link.setAttribute("href", this.target);
    link.setAttribute("data-href", this.target);
    link.setAttribute("aria-label", `Open ${this.label}`);
    link.textContent = `${this.emoji}\u00a0`;

    const open = (event: MouseEvent) => {
      if (event.button > 1) return;
      event.preventDefault();
      event.stopPropagation();
      const newTab = event.button === 1 || event.metaKey || event.ctrlKey;
      void this.workspace.openLinkText(this.target, this.sourcePath, newTab);
    };
    link.addEventListener("click", open);
    link.addEventListener("auxclick", open);
    return link;
  }
}

function decorateLinks(view: EditorView, cache: MetadataCache): DecorationSet {
  const { state, viewport } = view;
  const editor = state.field(editorInfoField, false);
  if (!editor?.file || !state.field(editorLivePreviewField, false)) return Decoration.none;
  const { file, app } = editor;

  const firstLine = state.doc.lineAt(viewport.from).number - 1;
  const lastLine = state.doc.lineAt(viewport.to).number - 1;
  const decorations = [];
  for (const link of cache.getFileCache(file)?.links ?? []) {
    const { start, end } = link.position;
    if (start.line < firstLine || start.line > lastLine || end.line >= state.doc.lines) continue;
    const from = state.doc.line(start.line + 1).from + start.col;
    const to = state.doc.line(end.line + 1).from + end.col;
    // The editor can be ahead of the file cache while the user is typing.
    if (to > state.doc.length || state.sliceDoc(from, to) !== link.original.replace(/\r\n/g, "\n")) continue;
    if (state.selection.ranges.some(range => range.from <= to && range.to >= from)) continue;

    const label = link.displayText || link.link;
    const emoji = linkEmoji(cache, link.link, file.path, label);
    if (emoji) {
      const widget = new EmojiWidget(emoji, link.link, file.path, label, app.workspace);
      decorations.push(Decoration.widget({ widget, side: -1 }).range(from));
    }
  }
  return Decoration.set(decorations, true);
}

export function registerNoteLinkEmoji(plugin: Plugin): void {
  const cache = plugin.app.metadataCache;
  const refreshers = new Set<() => void>();
  const readingCleanups = new Set<() => void>();
  const refreshEffect = StateEffect.define<null>();
  let frame: number | undefined;

  const scheduleRefresh = () => {
    if (frame !== undefined || !refreshers.size) return;
    frame = window.requestAnimationFrame(() => {
      frame = undefined;
      for (const refresh of refreshers) refresh();
    });
  };
  plugin.registerEvent(cache.on("changed", scheduleRefresh));
  plugin.registerEvent(cache.on("resolved", scheduleRefresh));
  plugin.registerEvent(cache.on("deleted", scheduleRefresh));
  plugin.registerEvent(plugin.app.vault.on("rename", scheduleRefresh));
  plugin.register(() => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    for (const cleanup of readingCleanups) cleanup();
  });

  plugin.registerMarkdownPostProcessor((element, context) => {
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>("a.internal-link[data-href]"));
    if (element.matches("a.internal-link[data-href]")) links.unshift(element as HTMLAnchorElement);
    const prefixes = new Map(links.map(link => [link, element.ownerDocument.createTextNode("")]));
    if (!prefixes.size) return;

    const refresh = () => {
      for (const [link, prefix] of prefixes) {
        const target = link.getAttribute("data-href");
        const label = prefix.parentNode === link
          ? (link.textContent ?? "").slice(prefix.length) : link.textContent ?? "";
        const emoji = target ? linkEmoji(cache, target, context.sourcePath, label) : null;
        if (emoji) {
          prefix.data = `${emoji}\u00a0`;
          if (prefix.parentNode !== link) link.prepend(prefix);
        } else {
          prefix.remove();
        }
      }
    };
    const cleanup = () => {
      for (const prefix of prefixes.values()) prefix.remove();
      refreshers.delete(refresh);
      readingCleanups.delete(cleanup);
    };
    const child = new MarkdownRenderChild(element);
    child.register(cleanup);
    context.addChild(child);
    refreshers.add(refresh);
    readingCleanups.add(cleanup);
    refresh();
  });

  plugin.registerEditorExtension(ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    private readonly refresh: () => void;

    constructor(view: EditorView) {
      this.decorations = decorateLinks(view, cache);
      this.refresh = () => view.dispatch({ effects: refreshEffect.of(null) });
      refreshers.add(this.refresh);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || update.selectionSet
        || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)
        || update.transactions.some(transaction => transaction.effects.some(effect => effect.is(refreshEffect)))) {
        this.decorations = decorateLinks(update.view, cache);
      }
    }

    destroy(): void { refreshers.delete(this.refresh); }
  }, { decorations: value => value.decorations }));
}
