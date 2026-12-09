import { App, Component, FuzzySuggestModal, TFile, parseFrontMatterAliases, setIcon } from "obsidian";
import { suggestRelatedNotes, wikiLinkContents } from "./related-note-matches";

class RelatedNotePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private files: TFile[], private choose: (file: TFile) => void) {
    super(app);
    this.setPlaceholder("Search for a related note…");
  }
  getItems(): TFile[] { return this.files; }
  getItemText(file: TFile): string { return file.path.replace(/\.md$/i, ""); }
  onChooseItem(file: TFile): void { this.choose(file); }
}

function linkTarget(link: string): string { return link.split(/[|#]/, 1)[0].trim(); }

export function attachRelatedNotesEditor(
  app: App, scope: Component, input: HTMLInputElement | HTMLTextAreaElement, container: HTMLElement,
  sourcePath: string, read: () => readonly string[], change: (links: readonly string[]) => void
): () => void {
  const bar = container.createDiv({ cls: "manager-related-note-editor", attr: { role: "group", "aria-label": "Related notes" } });
  const selected = bar.createDiv({ cls: "manager-related-note-options" });
  const suggestions = bar.createDiv({ cls: "manager-related-note-options", attr: { role: "group", "aria-label": "Suggested related notes" } });
  const pick = bar.createEl("button", { cls: "manager-related-note-pick", text: "Link note", attr: { type: "button" } });
  let timer: number | undefined;
  let active = true;

  const resolve = (link: string) => app.metadataCache.getFirstLinkpathDest(linkTarget(link) || sourcePath, sourcePath);
  const linkFor = (file: TFile) => {
    const target = app.metadataCache.fileToLinktext(file, sourcePath, true);
    return target === file.basename ? target : `${target}|${file.basename}`;
  };
  const linkedPaths = () => new Set([...read(), ...wikiLinkContents(input.value)].map(link => resolve(link)?.path));
  const availableFiles = () => {
    const linked = linkedPaths();
    return app.vault.getMarkdownFiles().filter(file => file.path !== sourcePath && !linked.has(file.path) &&
      !/[\[\]\r\n|#]|<!--/.test(file.path));
  };
  const setLinks = (links: readonly string[]) => {
    change(links);
    refresh();
    input.focus({ preventScroll: true });
  };
  const add = (file: TFile) => {
    const link = linkFor(file);
    if (active && !input.disabled && !read().includes(link) && !linkedPaths().has(file.path)) setLinks([...read(), link]);
  };
  const renderSuggestions = () => {
    suggestions.empty();
    pick.disabled = input.disabled;
    const draft = input.value.trim();
    if (!draft || input.disabled) return;
    const files = availableFiles().map(note => ({
      note, labels: [note.basename, ...(parseFrontMatterAliases(app.metadataCache.getFileCache(note)?.frontmatter ?? null) ?? [])]
    }));
    const matches = suggestRelatedNotes(draft, files);
    for (const file of matches) {
      const label = matches.some(other => other !== file && other.basename === file.basename)
        ? file.path.replace(/\.md$/i, "") : file.basename;
      const button = suggestions.createEl("button", {
        cls: "manager-related-note-suggestion", text: `Link ${label}`, attr: { type: "button", title: file.path }
      });
      button.onclick = () => add(file);
    }
  };
  const refresh = () => {
    window.clearTimeout(timer);
    selected.empty();
    for (const link of read()) {
      const name = link.split("|")[1]?.trim() || resolve(link)?.basename || linkTarget(link);
      const button = selected.createEl("button", {
        cls: "manager-related-note-selection", attr: { type: "button", title: `Remove ${name}`, "aria-label": `Remove ${name}` }
      });
      button.disabled = input.disabled;
      button.createSpan({ text: name });
      setIcon(button.createSpan(), "x");
      button.onclick = () => setLinks(read().filter(value => value !== link));
    }
    renderSuggestions();
  };
  pick.onclick = () => new RelatedNotePicker(app, availableFiles(), add).open();
  scope.registerDomEvent(input, "input", () => {
    window.clearTimeout(timer);
    suggestions.empty();
    timer = window.setTimeout(renderSuggestions, 150);
  });
  scope.register(() => { active = false; window.clearTimeout(timer); });
  refresh();
  return refresh;
}
