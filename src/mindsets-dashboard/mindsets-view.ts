import { ItemView, Modal, Notice, Plugin, setIcon, Setting, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { addDashboardRibbonIcon, disableDashboardTooltips } from "../shared/dashboard-tooltips";
import { extractLinkPath } from "../shared/note-links";

const VIEW_TYPE = "manager-mindsets";
const ROOT = "🍵 Mindsets";
const PAGE_SIZE = 50;
type ManagedFolders = string[] | null;
type SortMode = "recent" | "title";
type StatusFilter = "all" | "active" | "done";

interface MindsetNote {
  file: TFile;
  folder: string;
  title: string;
  tags: string[];
  status: unknown;
  searchable: string;
}

function insideMindsets(path: string): boolean {
  return path === ROOT || path.startsWith(ROOT + "/");
}

function folderEmoji(folder: string): string {
  if (!folder) return "🍵";
  if (folder === "Questions") return "💭";
  if (folder === "Writing") return "🖋️";
  return folder.match(/^\p{Extended_Pictographic}\S*/u)?.[0] ?? "📁";
}

function folderFor(path: string): string {
  const relative = path.slice(ROOT.length + 1);
  return relative.includes("/") ? relative.split("/")[0] : "Unfiled";
}

function titleFromProperties(file: TFile, properties: Record<string, unknown>): string {
  return typeof properties.title === "string" && properties.title.trim() ? properties.title.trim() : file.basename;
}

function queryMatches(query: string, searchable: string): boolean {
  const alternatives = query.toLocaleLowerCase().split(/[,，]/)
    .map(group => group.trim().split(/\s+/).filter(Boolean)).filter(terms => terms.length);
  return !alternatives.length || alternatives.some(terms => terms.every(term => searchable.includes(term)));
}

function textValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((item): item is string => typeof item === "string" && !!item.trim()).map(item => item.trim());
}

function relatedEntries(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value === "string") return [value];
  throw new Error("This note's related property uses an unsupported format.");
}

function noteFileName(value: string): string {
  const title = value.trim().replace(/\.md$/i, "").trimEnd();
  if (!title || title.startsWith(".") || /[\\/:*?"<>|#^\[\]\u0000-\u001f]|\.$/.test(title)) {
    throw new Error("Enter a valid note name without path or link characters.");
  }
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(title)) throw new Error("Choose a different note name.");
  return `${title}.md`;
}

class MindsetsView extends ItemView {
  private notes: TFile[] = [];
  private availableFolders: string[] = [];
  private folders: string[] = [];
  private selectedFolder = "";
  private selectedTag = "";
  private tagFilter!: HTMLButtonElement;
  private statusFilter: StatusFilter = "all";
  private sort: SortMode = "recent";
  private visibleLimit = PAGE_SIZE;
  private search!: HTMLInputElement;
  private clearSearch!: HTMLButtonElement;
  private categories!: HTMLElement;
  private results!: HTMLElement;
  private list!: HTMLElement;
  private linkSource?: TFile;
  private linking = false;
  constructor(
    leaf: WorkspaceLeaf,
    private getManagedFolders: () => ManagedFolders,
    private saveManagedFolders: (folders: string[]) => Promise<void>
  ) { super(leaf); }

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Mindsets"; }
  getIcon(): string { return "heart"; }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("manager-mindsets");
    this.register(disableDashboardTooltips(this.contentEl));
    const page = this.contentEl.createDiv({ cls: "manager-today-page" });
    const header = page.createDiv({ cls: "manager-today-header manager-mindsets-header" });
    header.createEl("h1", { text: "Mindsets" });
    const actions = header.createDiv({ cls: "manager-today-actions" });
    const refresh = actions.createEl("button", { attr: { type: "button", title: "Refresh Mindsets", "aria-label": "Refresh Mindsets" } });
    setIcon(refresh, "refresh-cw");
    refresh.onclick = () => this.reload();
    const manage = actions.createEl("button", { attr: { type: "button", title: "Manage Mindsets folders", "aria-label": "Manage Mindsets folders" } });
    setIcon(manage, "settings-2");
    manage.onclick = () => this.openFolderSettings();
    const add = actions.createEl("button", { cls: "manager-mindsets-add", attr: { type: "button", "aria-label": "New note" } });
    setIcon(add.createSpan({ attr: { "aria-hidden": "true" } }), "plus");
    add.createEl("span", { cls: "manager-mindsets-add-label", text: "New note" });
    add.onclick = () => this.openNewNote();

    this.categories = page.createDiv({ cls: "manager-mindsets-tabs", attr: { role: "tablist", "aria-label": "Filter by folder" } });
    const layout = page.createDiv({ cls: "manager-mindsets-layout" });
    const browser = layout.createDiv({ cls: "manager-mindsets-browser" });
    const toolbar = browser.createDiv({ cls: "manager-mindsets-toolbar" });
    const searchField = toolbar.createDiv({ cls: "manager-mindsets-search-field" });
    setIcon(searchField.createSpan({ cls: "manager-mindsets-search-icon", attr: { "aria-hidden": "true" } }), "search");
    this.search = searchField.createEl("input", {
      cls: "manager-mindsets-search", type: "search", placeholder: "Search Mindsets…",
      attr: { "aria-label": "Search Mindsets notes", "aria-description": "Separate alternative searches with a comma." }
    });
    this.search.oninput = () => { this.visibleLimit = PAGE_SIZE; this.renderResults(); };
    this.clearSearch = searchField.createEl("button", { cls: "manager-mindsets-search-clear", attr: { type: "button", "aria-label": "Clear search" } });
    setIcon(this.clearSearch, "x");
    this.clearSearch.onclick = () => { this.search.value = ""; this.visibleLimit = PAGE_SIZE; this.renderResults(); this.search.focus(); };

    this.tagFilter = toolbar.createEl("button", { cls: "manager-mindsets-tag-filter", attr: { type: "button" } });
    this.tagFilter.onclick = () => {
      this.selectedTag = "";
      this.visibleLimit = PAGE_SIZE;
      this.renderResults();
      this.search.focus();
    };
    const statusGroup = toolbar.createDiv({
      cls: "manager-mindsets-status-filter", attr: { role: "group", "aria-label": "Filter by status" }
    });
    for (const [value, label] of [["all", "All"], ["active", "Active"], ["done", "Done"]] as const) {
      const button = statusGroup.createEl("button", {
        text: label, attr: { type: "button", "aria-pressed": String(value === this.statusFilter),
          "aria-label": value === "all" ? "All statuses" : label }
      });
      button.onclick = () => {
        this.statusFilter = value;
        this.visibleLimit = PAGE_SIZE;
        statusGroup.querySelectorAll("button").forEach(option => {
          option.setAttribute("aria-pressed", String(option === button));
        });
        this.renderResults();
      };
    }
    const sort = toolbar.createDiv({ cls: "manager-mindsets-sort", attr: { role: "group", "aria-label": "Sort notes" } });
    for (const [mode, label] of [["recent", "Recent"], ["title", "A–Z"]] as const) {
      const button = sort.createEl("button", { cls: mode === this.sort ? "is-active" : "", text: label, attr: { type: "button", "aria-pressed": String(mode === this.sort) } });
      button.onclick = () => { this.sort = mode; sort.querySelectorAll("button").forEach(item => {
        item.classList.toggle("is-active", item === button);
        item.setAttribute("aria-pressed", String(item === button));
      }); this.renderResults(); };
    }
    const resultHeader = browser.createDiv({ cls: "manager-mindsets-results" });
    this.results = resultHeader.createDiv({ cls: "manager-today-section-header manager-mindsets-results-title", attr: { "aria-live": "polite" } });
    this.list = browser.createDiv({ cls: "manager-mindsets-list" });

    this.registerEvent(this.app.vault.on("create", file => { if (insideMindsets(file.path)) this.reload(); }));
    this.registerEvent(this.app.vault.on("delete", file => { if (insideMindsets(file.path)) this.reload(); }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => { if (insideMindsets(file.path) || insideMindsets(oldPath)) this.reload(); }));
    this.registerEvent(this.app.metadataCache.on("changed", file => { if (insideMindsets(file.path)) this.reload(); }));
    this.reload();
  }

  async onClose(): Promise<void> { this.contentEl.empty(); }

  private reload(): void {
    const root = this.app.vault.getAbstractFileByPath(ROOT);
    const notes: TFile[] = [];
    const folders: string[] = [];
    if (root instanceof TFolder) {
      for (const child of root.children) {
        if (child instanceof TFolder) folders.push(child.name);
        else if (child instanceof TFile && child.extension === "md") notes.push(child);
      }
      const visit = (folder: TFolder) => {
        for (const child of folder.children) {
          if (child instanceof TFolder) visit(child);
          else if (child instanceof TFile && child.extension === "md") notes.push(child);
        }
      };
      for (const child of root.children) if (child instanceof TFolder) visit(child);
    }
    const availableFolders = folders.sort((a, b) => a.localeCompare(b));
    this.availableFolders = availableFolders;
    const managedFolders = this.getManagedFolders();
    this.folders = managedFolders === null
      ? availableFolders
      : availableFolders.filter(folder => managedFolders.includes(folder));
    if (this.linkSource && !notes.includes(this.linkSource)) this.linkSource = undefined;
    this.notes = notes.filter(file => {
      const folder = folderFor(file.path);
      return folder === "Unfiled" || this.folders.includes(folder);
    });
    if (this.selectedFolder && !this.folders.includes(this.selectedFolder)) this.selectedFolder = "";
    this.render();
  }

  private render(): void {
    const counts = new Map<string, number>();
    const notes = this.notes.map(file => ({ file, folder: folderFor(file.path) }));
    for (const { folder } of notes) counts.set(folder, (counts.get(folder) ?? 0) + 1);
    this.categories.empty();
    const allCount = this.notes.length;
    const tabs = [["", "All", allCount] as const, ...this.folders.map(folder => [folder, folder, counts.get(folder) ?? 0] as const)];
    this.categories.setAttribute("aria-label", "Filter by folder");
    for (const [value, label, count] of tabs) {
      const button = this.categories.createEl("button", { cls: "manager-mindsets-tab", attr: {
        type: "button", role: "tab", "aria-selected": String(this.selectedFolder === value),
        "aria-label": value ? `${value} folder` : "All folders", title: value ? `${value} folder` : "All folders"
      } });
      button.createSpan({ text: folderEmoji(value), attr: { "aria-hidden": "true" } });
      button.createSpan({ text: label });
      button.createSpan({ cls: "manager-mindsets-count", text: String(count) });
      button.onclick = () => { this.selectedFolder = value; this.visibleLimit = PAGE_SIZE; this.render(); };
    }
    this.renderResults();
  }

  private renderResults(): void {
    this.clearSearch.hidden = !this.search.value;
    this.tagFilter.hidden = !this.selectedTag;
    this.tagFilter.setText(`#${this.selectedTag} ×`);
    this.tagFilter.setAttribute("aria-label", `Clear tag filter #${this.selectedTag}`);
    const notes: MindsetNote[] = this.notes.map(file => {
      const properties = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
      const tags = textValues(properties.tags);
      const searchable = [file.path, titleFromProperties(file, properties), ...textValues(properties.type), ...tags,
        ...textValues(properties.date), ...textValues(properties.finished), ...textValues(properties.desc),
        ...textValues(properties.source), ...textValues(properties.related), ...textValues(properties.color), ...textValues(properties.emoji)]
        .join(" ").toLocaleLowerCase();
      return {
        file, folder: folderFor(file.path), title: titleFromProperties(file, properties), tags,
        status: properties.status, searchable
      };
    }).filter(note => (!this.selectedFolder || note.folder === this.selectedFolder)
      && (!this.selectedTag || note.tags.some(tag => tag.replace(/^#/, "").toLocaleLowerCase() === this.selectedTag.toLocaleLowerCase()))
      && queryMatches(this.search.value, note.searchable)
      && (this.statusFilter === "all"
        || (this.statusFilter === "active" && note.status === false)
        || (this.statusFilter === "done" && note.status === true))
    );
    notes.sort((a, b) => this.sort === "title"
      ? a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) || a.file.path.localeCompare(b.file.path)
      : b.file.stat.mtime - a.file.stat.mtime || a.title.localeCompare(b.title));

    this.results.empty();
    const section = this.selectedFolder || "All";
    this.results.createEl("h2", { text: section });
    this.results.createSpan({ cls: "manager-mindsets-muted", text: `${notes.length} ${notes.length === 1 ? "note" : "notes"}` });
    this.list.empty();
    if (!notes.length) {
      this.list.createEl("p", { cls: "manager-mindsets-empty", text: this.notes.length ? "No notes match these filters." : "No notes found in 🍵 Mindsets." });
      return;
    }
    const list = this.list.createEl("ul", { cls: "manager-mindsets-rows" });
    for (const note of notes.slice(0, this.visibleLimit)) this.renderNoteRow(list, note);
    if (notes.length > this.visibleLimit) {
      const more = this.list.createEl("button", { cls: "manager-mindsets-more", text: `Show ${Math.min(PAGE_SIZE, notes.length - this.visibleLimit)} more notes`, attr: { type: "button" } });
      more.onclick = () => { this.visibleLimit += PAGE_SIZE; this.renderResults(); };
    }
  }

  private renderNoteRow(list: HTMLElement, note: MindsetNote): void {
    const item = list.createEl("li", { cls: "manager-mindsets-row" });
    const open = item.createEl("button", { cls: "manager-mindsets-note", attr: { type: "button", "aria-label": `Open ${note.title}` } });
    open.createSpan({
      cls: "manager-mindsets-note-icon", text: folderEmoji(note.folder), attr: { "aria-hidden": "true" }
    });
    const identity = open.createSpan({ cls: "manager-mindsets-note-identity" });
    identity.createSpan({ cls: "manager-mindsets-note-title", text: note.title });
    if (note.tags.length) {
      const metadata = item.createSpan({ cls: "manager-mindsets-note-metadata" });
      for (const tag of note.tags) {
        const name = tag.replace(/^#/, "");
        const button = metadata.createEl("button", {
          cls: "manager-mindsets-pill manager-mindsets-tag", text: `#${name}`,
          attr: { type: "button", "aria-label": `Filter by tag #${name}` }
        });
        button.onclick = () => {
          this.selectedTag = name;
          this.visibleLimit = PAGE_SIZE;
          this.renderResults();
          this.tagFilter.focus();
        };
      }
    }
    open.onclick = () => void this.app.workspace.getLeaf(true).openFile(note.file).catch(() => new Notice("Could not open the note."));
    if (typeof note.status === "boolean") {
      const completed = note.status === true;
      const status = item.createEl("button", {
        cls: "manager-mindsets-status" + (completed ? " is-done" : " is-active"),
        text: completed ? "Done" : "Active",
        attr: { type: "button", title: completed ? `Reopen ${note.title}` : `Mark ${note.title} done`, "aria-label": completed ? `Reopen ${note.title}` : `Mark ${note.title} done` }
      });
      status.onclick = async () => {
        status.disabled = true;
        try {
          await this.app.fileManager.processFrontMatter(note.file, properties => {
            properties.status = !completed;
          });
          this.reload();
        } catch (error) {
          new Notice(error instanceof Error ? error.message : "Could not update note status.");
          status.disabled = false;
        }
      };
    } else item.createSpan({ cls: "manager-mindsets-status-placeholder", attr: { "aria-hidden": "true" } });
    const relate = item.createEl("button", { cls: "manager-mindsets-relate", attr: {
      type: "button", title: "Relate notes", "aria-label": `Relate ${note.title}`, "aria-pressed": String(this.linkSource === note.file)
    } });
    setIcon(relate, "link");
    relate.onclick = () => void this.selectRelatedNote(note.file, relate);
  }

  private async selectRelatedNote(file: TFile, button: HTMLButtonElement): Promise<void> {
    if (this.linking) return;
    if (this.linkSource === file) {
      this.list.querySelector('.manager-mindsets-relate[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      this.linkSource = undefined;
      return;
    }
    if (!this.linkSource) {
      this.linkSource = file;
      button.setAttribute("aria-pressed", "true");
      return;
    }
    this.linking = true;
    try {
      await this.linkNotes(this.linkSource, file);
      this.linkSource = undefined;
      this.reload();
    } catch (cause) {
      new Notice(cause instanceof Error ? cause.message : "Could not link the notes.");
    } finally {
      this.linking = false;
    }
  }

  private resolveRelated(entry: unknown, source: TFile): TFile | null {
    const raw = extractLinkPath(entry);
    if (!raw) return null;
    const target = raw.replace(/^<(.+)>$/, "$1");
    const resolved = this.app.metadataCache.getFirstLinkpathDest(target, source.path);
    return resolved instanceof TFile && resolved.extension === "md" ? resolved : null;
  }

  private async linkNotes(first: TFile, second: TFile): Promise<void> {
    if (!this.notes.includes(first) || !this.notes.includes(second)) throw new Error("Both notes must still be in the Mindsets dashboard.");
    const updates = [[first, second], [second, first]] as const;
    const results = await Promise.allSettled(updates.map(([file, related]) => {
      const link = this.app.fileManager.generateMarkdownLink(related, file.path);
      return this.app.fileManager.processFrontMatter(file, properties => {
        const entries = relatedEntries(properties.related);
        const exists = textValues(entries).some(entry => this.resolveRelated(entry, file) === related);
        if (!exists) properties.related = [...entries, link];
      });
    }));
    const failed = results.flatMap((result, index) => result.status === "rejected"
      ? [`${updates[index][0].basename} (${result.reason instanceof Error ? result.reason.message : String(result.reason)})`]
      : []);
    if (failed.length) throw new Error(`Could not update ${failed.join(", ")}. Select the second note again to retry.`);
  }

  private openFolderSettings(): void {
    const modal = new Modal(this.app);
    modal.modalEl.addClass("manager-mindsets-settings-modal");
    modal.setTitle("Manage Mindsets folders");
    modal.contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Choose which folders appear in the Mindsets dashboard and are available for new notes."
    });
    const available = [...this.availableFolders];
    const configured = this.getManagedFolders();
    const selected = new Set(configured === null ? available : configured.filter(folder => available.includes(folder)));
    const list = modal.contentEl.createDiv({ cls: "manager-mindsets-folder-settings" });
    if (!available.length) list.createEl("p", { text: "No folders found in 🍵 Mindsets." });
    const updateToggles: Array<(value: boolean) => void> = [];
    for (const folder of available) {
      new Setting(list).setName(folder).addToggle(toggle => {
        toggle.setValue(selected.has(folder)).onChange(value => {
          if (value) selected.add(folder);
          else selected.delete(folder);
        });
        updateToggles.push(value => toggle.setValue(value));
      });
    }
    const actions = modal.contentEl.createDiv({ cls: "manager-mindsets-form-actions" });
    actions.createEl("button", { text: "Select all", attr: { type: "button" } }).onclick = () => {
      available.forEach(folder => selected.add(folder));
      updateToggles.forEach(update => update(true));
    };
    actions.createEl("button", { text: "Clear all", attr: { type: "button" } }).onclick = () => {
      selected.clear();
      updateToggles.forEach(update => update(false));
    };
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta", attr: { type: "button" } });
    save.onclick = async () => {
      save.disabled = true;
      try {
        await this.saveManagedFolders(available.filter(folder => selected.has(folder)));
        modal.close();
        this.reload();
      } catch {
        new Notice("Could not save Mindsets folder settings.");
        save.disabled = false;
      }
    };
    modal.open();
  }

  private openNewNote(): void {
    const modal = new Modal(this.app);
    modal.setTitle("New Mindsets note");
    const form = modal.contentEl.createEl("form", { cls: "manager-mindsets-form" });
    const nameLabel = form.createEl("label", { text: "Note name" });
    const name = nameLabel.createEl("input", { type: "text", attr: { required: "" } });
    const folderLabel = form.createEl("label", { text: "Folder" });
    const folder = folderLabel.createEl("select", { attr: { required: "" } });
    for (const value of this.folders) folder.createEl("option", { value, text: value });
    if (!this.folders.length) form.createEl("p", { cls: "manager-mindsets-muted", text: "Select a folder in Manage Mindsets folders before creating a note." });
    if (this.selectedFolder) folder.value = this.selectedFolder;
    const error = form.createEl("div", { attr: { role: "alert" } });
    const actions = form.createDiv({ cls: "manager-mindsets-form-actions" });
    actions.createEl("button", { text: "Cancel", attr: { type: "button" } }).onclick = () => modal.close();
    const create = actions.createEl("button", { text: "Create note", cls: "mod-cta", attr: { type: "submit" } });
    create.disabled = !this.folders.length;
    form.onsubmit = async event => {
      event.preventDefault();
      if (create.disabled) return;
      error.empty();
      create.disabled = true;
      try {
        const filename = noteFileName(name.value);
        const parent = this.app.vault.getAbstractFileByPath(`${ROOT}/${folder.value}`);
        if (!(parent instanceof TFolder)) throw new Error("The selected Mindsets folder could not be found.");
        if (parent.children.some(child => child.name.toLowerCase() === filename.toLowerCase())) {
          throw new Error("A note with that name already exists in the selected folder.");
        }
        const file = await this.app.vault.create(`${parent.path}/${filename}`, "");
        modal.close();
        await this.app.workspace.getLeaf(true).openFile(file);
      } catch (cause) {
        error.setText(cause instanceof Error ? cause.message : "Could not create the note.");
        create.disabled = false;
      }
    };
    modal.open();
    name.focus();
  }
}

export function registerMindsetsView(
  plugin: Plugin,
  getManagedFolders: () => ManagedFolders,
  saveManagedFolders: (folders: string[]) => Promise<void>
): () => Promise<void> {
  plugin.registerView(VIEW_TYPE, leaf => new MindsetsView(leaf, getManagedFolders, saveManagedFolders));
  const open = async (): Promise<void> => {
    const workspace = plugin.app.workspace;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  };
  addDashboardRibbonIcon(plugin, "heart", "Open mindsets dashboard", () => void open());
  plugin.addCommand({ id: "open-mindsets-dashboard", name: "Open Mindsets dashboard", icon: "heart", callback: open });
  return open;
}
