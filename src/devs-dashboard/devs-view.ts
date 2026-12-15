import { getLinkpath, ItemView, Menu, Modal, Notice, Plugin, setIcon, stringifyYaml, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { extractLinkPath } from "../shared/note-links";
import { addNoteCategory, categoryKey, FEATURED_CATEGORIES, linkLabel, moveNoteCategory, noteCategories } from "./categories";
import { devNoteFileName } from "./new-note";
import { addRelatedNote, metadataValues, SEARCHABLE_FIELDS } from "./note-metadata";
import { attachRelatedLines, RelatedLineRow } from "./related-lines";

const VIEW_TYPE = "manager-devs";
const ROOT = "💻 Devs";
const ICON = "code-2";
const PAGE_SIZE = 30;
const NOTE_DRAG_TYPE = "application/x-manager-devs-note";
const noteTitleOrder = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const SORT_OPTIONS = [["title", "A–Z"], ["recent", "Recent"]] as const;

function inDevs(path: string): boolean { return path === ROOT || path.startsWith(ROOT + "/"); }
function noteFolders(file: TFile): string[] {
  return file.path.slice(ROOT.length + 1).split("/").slice(0, -1);
}

interface CategoryGroup {
  label: string;
  count: number;
  value?: string;
}

interface DashboardNote {
  file: TFile;
  categories: Map<string, string>;
  searchable: string;
  categoryValues: string[];
  aliases: string[];
  related: string[];
}

class DevsView extends ItemView {
  private notes: TFile[] = [];
  private groups: CategoryGroup[] = [];
  private category = "";
  private selectedCategoryLabel = "";
  private visibleLimit = PAGE_SIZE;
  private sort: (typeof SORT_OPTIONS)[number][0] = "recent";
  private dragged?: DashboardNote;
  private search!: HTMLInputElement;
  private categories!: HTMLElement;
  private categorySelect!: HTMLSelectElement;
  private results!: HTMLElement;
  private list!: HTMLElement;
  private redrawRelatedLines?: () => void;
  private pinnedRelatedPath?: string;
  private add!: HTMLButtonElement;

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Devs dashboard"; }
  getIcon(): string { return ICON; }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("manager-devs");
    const board = this.contentEl.createDiv({ cls: "manager-today-page" });
    const header = board.createDiv({ cls: "manager-today-header manager-devs-header" });
    header.createEl("h1", { text: "Devs" });
    const actions = header.createDiv({ cls: "manager-today-actions" });
    this.add = actions.createEl("button", { cls: "manager-devs-add", attr: { type: "button" } });
    setIcon(this.add.createSpan({ attr: { "aria-hidden": "true" } }), "plus");
    this.add.createSpan({ text: "New note" });
    this.add.onclick = () => this.openNewNote();

    const layout = board.createDiv({ cls: "manager-devs-layout" });
    this.categories = layout.createEl("aside", { cls: "manager-devs-categories", attr: { "aria-label": "Filter by category" } });
    const browser = layout.createDiv({ cls: "manager-devs-browser" });
    const toolbar = browser.createDiv({ cls: "manager-devs-toolbar" });
    const searchField = toolbar.createDiv({ cls: "manager-devs-search-field" });
    setIcon(searchField.createSpan({ cls: "manager-devs-search-icon", attr: { "aria-hidden": "true" } }), "search");
    this.search = searchField.createEl("input", {
      cls: "manager-devs-search", type: "search", placeholder: "Search Devs notes…",
      attr: { "aria-label": "Search Devs notes" }
    });
    this.search.oninput = () => {
      this.visibleLimit = PAGE_SIZE;
      this.renderList();
    };
    this.categorySelect = toolbar.createEl("select", { cls: "manager-devs-category-select", attr: { "aria-label": "Filter by category" } });
    this.categorySelect.onchange = () => this.selectCategory(this.categorySelect.value);
    const sortControls = toolbar.createDiv({
      cls: "manager-today-tabs manager-devs-sort", attr: { role: "group", "aria-label": "Sort notes" }
    });
    for (const [mode, label] of SORT_OPTIONS) {
      const active = mode === this.sort;
      const button = sortControls.createEl("button", {
        cls: active ? "is-active" : "", text: label, attr: { type: "button", "aria-pressed": String(active) }
      });
      button.onclick = () => {
        if (mode === this.sort) return;
        this.sort = mode;
        sortControls.querySelectorAll("button").forEach(option => {
          option.classList.toggle("is-active", option === button);
          option.setAttribute("aria-pressed", String(option === button));
        });
        this.visibleLimit = PAGE_SIZE;
        this.renderList();
      };
    }
    const results = browser.createEl("section", { cls: "manager-devs-results", attr: { "aria-label": "Notes" } });
    this.results = results.createDiv({ cls: "manager-today-section-header manager-devs-results-title", attr: { "aria-live": "polite" } });
    this.list = results.createDiv({ cls: "manager-devs-list" });
    const resizeObserver = new ResizeObserver(() => this.redrawRelatedLines?.());
    resizeObserver.observe(this.list);
    this.register(() => resizeObserver.disconnect());
    this.refresh();

    const refreshPath = (file: TAbstractFile) => { if (inDevs(file.path)) this.refresh(); };
    this.registerEvent(this.app.vault.on("create", refreshPath));
    this.registerEvent(this.app.vault.on("delete", refreshPath));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (inDevs(file.path) || inDevs(oldPath)) this.refresh();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", file => {
      if (!inDevs(file.path)) return;
      this.renderList();
    }));
  }

  private openNewNote(): void {
    const modal = new Modal(this.app);
    modal.setTitle("New Devs note");
    const form = modal.contentEl.createEl("form", { cls: "manager-devs-form" });
    const nameLabel = form.createEl("label", { text: "Note name" });
    const name = nameLabel.createEl("input", { type: "text", attr: { required: "" } });
    const categoryLabel = form.createEl("label", { text: "Category (optional)" });
    const category = categoryLabel.createEl("input", { type: "text" });
    category.value = this.selectedCategoryLabel === "Uncategorized" ? "" : this.selectedCategoryLabel;
    const error = form.createEl("div", { attr: { role: "alert" } });
    const actions = form.createDiv({ cls: "manager-devs-controls" });
    const create = actions.createEl("button", { cls: "mod-cta", text: "Create note", attr: { type: "submit" } });
    modal.open();
    name.focus();

    form.onsubmit = async event => {
      event.preventDefault();
      if (create.disabled) return;
      error.empty();
      create.disabled = true;
      let file: TFile;
      try {
        const filename = devNoteFileName(name.value);
        const root = this.app.vault.getAbstractFileByPath(ROOT);
        if (!(root instanceof TFolder)) throw new Error("The Devs folder could not be found.");
        const path = `${root.path}/${filename}`;
        if (root.children.some(child => child.name.toLowerCase() === filename.toLowerCase())) {
          throw new Error("A note with that name already exists in the Devs folder.");
        }
        const value = category.value.trim();
        const content = value ? `---\n${stringifyYaml({ category: [value] }).trimEnd()}\n---\n` : "";
        file = await this.app.vault.create(path, content);
      } catch (cause) {
        error.setText(cause instanceof Error ? cause.message : "Could not create the note.");
        create.disabled = false;
        return;
      }
      modal.close();
      try {
        await this.app.workspace.getLeaf(true).openFile(file);
      } catch {
        new Notice("Note created. Open it from the Devs folder.");
      }
    };
  }

  private refresh(): void {
    const root = this.app.vault.getAbstractFileByPath(ROOT);
    this.notes = [];
    if (root instanceof TFolder) {
      const visit = (folder: TFolder) => {
        for (const file of folder.children) {
          if (file instanceof TFolder) visit(file);
          else if (file instanceof TFile && file.extension === "md") this.notes.push(file);
        }
      };
      visit(root);
    }
    this.add.disabled = !(root instanceof TFolder);
    this.renderList();
  }

  private selectCategory(key: string): void {
    this.category = key;
    this.visibleLimit = PAGE_SIZE;
    this.renderList();
  }

  private renderList(): void {
    this.clearDrag();
    const query = this.search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const notes: DashboardNote[] = this.notes.map(file => {
      const cache = this.app.metadataCache.getFileCache(file);
      const props = cache?.frontmatter ?? {};
      const categories = new Map(noteCategories(props.category, noteFolders(file)).map(label => [categoryKey(label), label]));
      const searchable = [file.path, ...categories.values(), ...SEARCHABLE_FIELDS.flatMap(field => metadataValues(props[field]))]
        .join(" ").toLocaleLowerCase();
      return {
        file, categories, searchable,
        categoryValues: metadataValues(props.category),
        aliases: metadataValues(props.aliases),
        related: metadataValues(props.related)
      };
    }).sort((a, b) => b.file.stat.mtime - a.file.stat.mtime
      || a.file.basename.localeCompare(b.file.basename) || a.file.path.localeCompare(b.file.path));
    const groups = new Map<string, CategoryGroup>();
    for (const note of notes) {
      for (const [key, category] of note.categories) {
        let group = groups.get(key);
        if (!group) {
          const label = FEATURED_CATEGORIES.find(name => categoryKey(name) === key) ?? category;
          group = { label, count: 0 };
          groups.set(key, group);
        }
        group.value ??= note.categoryValues.find(value => categoryKey(linkLabel(value)) === key);
        group.count++;
      }
    }
    if (this.category && !groups.has(this.category)) this.category = "";
    this.selectedCategoryLabel = groups.get(this.category)?.label ?? "";
    const featured = FEATURED_CATEGORIES.map(categoryKey);
    const ordered = [...groups].sort(([keyA, a], [keyB, b]) => {
      const rank = (key: string) => featured.includes(key) ? featured.indexOf(key) : featured.length;
      return rank(keyA) - rank(keyB) || a.label.localeCompare(b.label);
    });
    this.groups = ordered.map(([, group]) => group);
    this.renderCategories(notes.length, ordered);
    const matches = notes.filter(note =>
      (!this.category || note.categories.has(this.category))
      && query.every(term => note.searchable.includes(term)));
    if (this.sort === "title") {
      matches.sort((a, b) => noteTitleOrder.compare(a.file.basename, b.file.basename) || a.file.path.localeCompare(b.file.path));
    }
    this.renderResults(matches);
  }

  private renderCategories(total: number, ordered: [string, CategoryGroup][]): void {
    const focused = this.categories.contains(this.categories.ownerDocument.activeElement);
    this.categories.empty();
    this.categories.createEl("h2", { text: "Categories" });
    this.categorySelect.empty();
    for (const [key, group] of [["", { label: "All notes", count: total }] as const, ...ordered]) {
      const { label, count } = group;
      const active = key === this.category;
      const button = this.categories.createEl("button", {
        cls: "manager-devs-category", attr: { type: "button", "aria-pressed": String(active) }
      });
      setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), "folder");
      button.createSpan({ text: label });
      button.createSpan({ cls: "manager-devs-muted", text: String(count) });
      button.onclick = () => this.selectCategory(key);
      if (key) {
        this.registerNoteDrop(button, note => !note.categories.has(key),
          note => this.addCategory(note.file, group.value ?? group.label), "Could not add the category.");
      }
      if (active && focused) button.focus({ preventScroll: true });
      this.categorySelect.createEl("option", { text: `${label} (${count})`, value: key });
    }
    this.categorySelect.value = this.category;
  }

  private renderResults(notes: DashboardNote[]): void {
    this.redrawRelatedLines = undefined;
    this.results.empty();
    this.results.createEl("h2", { cls: "manager-dashboard-heading", text: this.selectedCategoryLabel || "All notes" });
    this.results.createSpan({ cls: "manager-devs-muted", text: `${notes.length} ${notes.length === 1 ? "note" : "notes"}` });
    this.list.empty();
    if (!notes.length) {
      const empty = this.list.createDiv({ cls: "manager-devs-empty" });
      const filtered = this.category || this.search.value.trim();
      empty.createEl("p", { text: this.add.disabled ? "The 💻 Devs folder could not be found."
        : filtered ? "No notes match your filters." : "No notes yet." });
      if (filtered && !this.add.disabled) {
        const clear = empty.createEl("button", { text: "Clear filters", attr: { type: "button" } });
        clear.onclick = () => {
          this.search.value = "";
          this.selectCategory("");
          this.search.focus();
        };
      }
      return;
    }

    const body = this.list.createDiv({ cls: "manager-devs-list-body" });
    const rows = body.createEl("ul", { cls: "manager-devs-rows" });
    const lineRows = new Map<string, RelatedLineRow>();
    const nameCounts = new Map<string, number>();
    for (const { file } of notes) nameCounts.set(file.basename, (nameCounts.get(file.basename) ?? 0) + 1);
    for (const note of notes.slice(0, this.visibleLimit)) {
      const item = rows.createEl("li");
      const row = item.createEl("button", {
        cls: "manager-devs-note", attr: { type: "button", "aria-haspopup": "menu", "aria-keyshortcuts": "Shift+F10" }
      });
      row.draggable = true;
      row.ondragstart = event => {
        if (!event.dataTransfer) return;
        event.stopPropagation();
        this.dragged = note;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData(NOTE_DRAG_TYPE, "note");
      };
      row.ondragend = () => this.clearDrag();
      this.registerNoteDrop(item, dragged => dragged.file !== note.file,
        dragged => this.linkNote(dragged.file, note.file), "Could not link the notes.");
      setIcon(row.createSpan({ cls: "manager-devs-note-icon", attr: { "aria-hidden": "true" } }), "file-text");
      const identity = row.createSpan({ cls: "manager-devs-note-identity" });
      const heading = identity.createSpan({ cls: "manager-devs-note-heading" });
      heading.createSpan({ cls: "manager-devs-note-title", text: note.file.basename });
      if (!this.category) {
        for (const label of note.categories.values()) {
          heading.createSpan({ cls: "manager-devs-category-pill", text: label });
        }
      }
      if ((nameCounts.get(note.file.basename) ?? 0) > 1) {
        heading.createSpan({ cls: "manager-devs-muted", text: noteFolders(note.file).join("/") || "Devs" });
      }
      if (note.aliases.length) {
        identity.createSpan({ cls: "manager-devs-muted", text: note.aliases.map(alias => alias.trim()).join(" · ") });
      }
      this.bindNoteActions(row, note);
      const relatedPaths = new Set<string>();
      for (const entry of note.related) {
        const related = this.resolveRelated(entry, note.file.path);
        if (related) relatedPaths.add(related.path);
      }
      lineRows.set(note.file.path, { item, button: row, title: note.file.basename, relatedPaths });
    }
    this.redrawRelatedLines = attachRelatedLines(body, lineRows, this.pinnedRelatedPath, path => {
      this.pinnedRelatedPath = path;
    });
    if (notes.length > this.visibleLimit) {
      const more = this.list.createEl("button", {
        cls: "manager-devs-more", text: `Show ${Math.min(PAGE_SIZE, notes.length - this.visibleLimit)} more notes`,
        attr: { type: "button" }
      });
      more.onclick = () => {
        const firstNew = this.visibleLimit;
        this.visibleLimit += PAGE_SIZE;
        this.renderResults(notes);
        this.list.querySelectorAll<HTMLButtonElement>(".manager-devs-note")[firstNew]?.focus();
      };
    }
  }

  private bindNoteActions(row: HTMLButtonElement, note: DashboardNote): void {
    const window = row.ownerDocument.defaultView;
    let hold: { timer: number; x: number; y: number } | undefined;
    let menuOpenedForGesture = false;
    const cancelHold = () => {
      if (hold) window?.clearTimeout(hold.timer);
      hold = undefined;
    };
    const showMenu = (x: number, y: number) => {
      if (!row.isConnected || menuOpenedForGesture) return;
      menuOpenedForGesture = true;
      const menu = new Menu();
      menu.addItem(item => item.setTitle("Move to category").setIcon("arrow-right-left").onClick(() => this.openMoveNote(note)));
      menu.showAtPosition({ x, y }, row.ownerDocument);
    };
    row.onclick = event => {
      if (menuOpenedForGesture && event.detail > 0) return;
      void this.app.workspace.getLeaf(true).openFile(note.file).catch(() => new Notice("Could not open the note."));
    };
    row.oncontextmenu = event => {
      event.preventDefault();
      event.stopPropagation();
      cancelHold();
      showMenu(event.clientX, event.clientY);
    };
    row.onkeydown = event => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      event.stopPropagation();
      menuOpenedForGesture = false;
      const bounds = row.getBoundingClientRect();
      showMenu(bounds.left, bounds.bottom);
    };
    row.onpointerdown = event => {
      cancelHold();
      menuOpenedForGesture = false;
      if (!window || event.pointerType !== "touch" || !event.isPrimary) return;
      const { clientX: x, clientY: y } = event;
      hold = { x, y, timer: window.setTimeout(() => {
        cancelHold();
        showMenu(x, y);
      }, 500) };
    };
    row.onpointermove = event => {
      if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10) cancelHold();
    };
    for (const event of ["pointerup", "pointercancel", "pointerleave", "dragstart"] as const) {
      row.addEventListener(event, cancelHold);
    }
  }

  private clearDrag(): void {
    this.dragged = undefined;
    this.contentEl.querySelector(".is-drop-target")?.classList.remove("is-drop-target");
  }

  private registerNoteDrop(
    button: HTMLElement, accepts: (note: DashboardNote) => boolean,
    apply: (note: DashboardNote) => Promise<void>, fallbackError: string
  ): void {
    button.ondragover = event => {
      if (!this.dragged || !accepts(this.dragged) || !event.dataTransfer?.types.includes(NOTE_DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "copy";
      button.classList.add("is-drop-target");
    };
    button.ondragleave = event => {
      if (!button.contains(event.relatedTarget as Node | null)) button.classList.remove("is-drop-target");
    };
    button.ondrop = event => {
      const drag = this.dragged;
      if (!drag || !event.dataTransfer?.types.includes(NOTE_DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      this.clearDrag();
      if (!accepts(drag)) return;
      void apply(drag).catch(cause => {
        new Notice(cause instanceof Error ? cause.message : fallbackError);
      });
    };
  }

  private async addCategory(file: TFile, target: string): Promise<void> {
    if (!inDevs(file.path)) throw new Error("This note is no longer in the Devs folder.");
    await this.app.fileManager.processFrontMatter(file, properties => {
      addNoteCategory(properties, noteFolders(file), target);
    });
  }

  private async linkNote(dragged: TFile, destination: TFile): Promise<void> {
    if (!this.notes.includes(dragged) || !this.notes.includes(destination)) {
      throw new Error("Both notes must still be in the Devs folder.");
    }
    const link = this.app.fileManager.generateMarkdownLink(dragged, destination.path);
    await this.app.fileManager.processFrontMatter(destination, properties => {
      addRelatedNote(properties, link, entry => this.resolveRelated(entry, destination.path) === dragged);
    });
  }

  private resolveRelated(entry: string, sourcePath: string): TFile | null {
    const target = extractLinkPath(entry);
    if (!target || /^(?:[\w+.-]+:|\/\/)/.test(target)) return null;
    const path = getLinkpath(target.replace(/^<(.+)>$/, "$1"));
    if (!path) return null;
    const resolve = (value: string) => this.app.metadataCache.getFirstLinkpathDest(value, sourcePath);
    const resolved = resolve(path);
    if (resolved || !/%[\da-f]{2}/i.test(path)) return resolved;
    try {
      return resolve(decodeURIComponent(path));
    } catch {
      return null;
    }
  }

  private async updateCategory(file: TFile, source: string, target: string): Promise<void> {
    if (!inDevs(file.path)) throw new Error("This note is no longer in the Devs folder.");
    await this.app.fileManager.processFrontMatter(file, properties => {
      moveNoteCategory(properties, noteFolders(file), source, target);
    });
  }

  private openMoveNote(note: DashboardNote): void {
    const modal = new Modal(this.app);
    modal.setTitle("Move to category");
    const form = modal.contentEl.createEl("form", { cls: "manager-devs-form" });
    form.createEl("div", { text: note.file.basename });

    const sourceLabel = form.createEl("label", { text: "From category" });
    const source = sourceLabel.createEl("select", { attr: { required: "" } });
    for (const [key, label] of note.categories) {
      source.createEl("option", { value: key, text: label });
    }
    if (this.category) source.value = this.category;
    sourceLabel.hidden = source.options.length === 1;

    const destinationLabel = form.createEl("label", { text: "To category" });
    const destination = destinationLabel.createEl("select", { attr: { required: "" } });
    destination.createEl("option", { value: "", text: "Choose a category" });
    const choices = this.groups;
    for (const [index, group] of choices.entries()) {
      destination.createEl("option", { value: String(index), text: group.label });
    }
    destination.createEl("option", { value: "new", text: "New category…" });
    const nameLabel = form.createEl("label", { text: "Category name" });
    const name = nameLabel.createEl("input", { type: "text" });
    const updateDestination = () => {
      for (const [index, group] of choices.entries()) {
        const option = destination.options[index + 1];
        option.disabled = categoryKey(group.label) === source.value;
        if (option.disabled && option.selected) destination.value = "";
      }
      nameLabel.hidden = destination.value !== "new";
      name.required = !nameLabel.hidden;
    };
    source.onchange = updateDestination;
    destination.onchange = updateDestination;
    updateDestination();

    const error = form.createEl("div", { attr: { role: "alert" } });
    const actions = form.createDiv({ cls: "manager-devs-controls" });
    const move = actions.createEl("button", { cls: "mod-cta", text: "Move note", attr: { type: "submit" } });
    form.onsubmit = async event => {
      event.preventDefault();
      if (move.disabled || !source.value || !destination.value) return;
      const group = choices[Number(destination.value)];
      const target = destination.value === "new" ? name.value.trim() : group.value ?? group.label;
      const from = source.value;
      move.disabled = true;
      error.empty();
      try {
        await this.updateCategory(note.file, from, target);
        modal.close();
      } catch (cause) {
        error.setText(cause instanceof Error ? cause.message : "Could not move the note.");
        move.disabled = false;
      }
    };
    modal.open();
    destination.focus();
  }
}

export function registerDevsView(plugin: Plugin): void {
  plugin.registerView(VIEW_TYPE, leaf => new DevsView(leaf));
  const openDashboard = async () => {
    const workspace = plugin.app.workspace;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  };
  plugin.addRibbonIcon(ICON, "Open Devs dashboard", () => void openDashboard());
  plugin.addCommand({
    id: "open-devs-dashboard", name: "Open Devs dashboard", icon: ICON,
    callback: openDashboard
  });
}
