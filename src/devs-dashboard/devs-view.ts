import { addSidebarMore, createSidebarSection, SIDEBAR_FILTER_LIMIT } from "../shared/dashboard-sidebar";
import { addDashboardAliasToggle, renderDashboardAliases, type DashboardAliasPreferences } from "../shared/dashboard-aliases";
import { getFrontMatterInfo, getLinkpath, ItemView, Menu, Modal, Notice, parseYaml, Plugin, setIcon, stringifyYaml, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { extractLinkPath } from "../shared/note-links";
import { addNoteCategory, categoryKey, FEATURED_CATEGORIES, linkLabel, moveNoteCategory, noteCategories } from "./categories";
import { DEVS_FOLDER, devNoteFileName } from "./new-note";
import { addRelatedNote, devSearchMatcher, metadataEntries, metadataValues, SEARCHABLE_FIELDS } from "./note-metadata";
import { checkParentChain, setNoteParent, TreeRow, treeRows, visibleTreeRows } from "./note-tree";
import { DevsProperty, PropertySnapshot, propertySnapshot, restoreProperty, sameProperty } from "./note-undo";
import { attachRelatedLines, RelatedLineRow } from "./related-lines";
import { addDashboardRibbonIcon, disableDashboardTooltips } from "../shared/dashboard-tooltips";

const VIEW_TYPE = "manager-devs";
const ICON = "code-2";
const PAGE_SIZE = 30;
const NOTE_DRAG_TYPE = "application/x-manager-devs-note";
const noteTitleOrder = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const SORT_OPTIONS = [["title", "A–Z"], ["recent", "Recent"]] as const;

export interface NoteDashboardOptions {
  viewType: string;
  title: string;
  singular: string;
  icon: string;
  folder: () => string;
  noteType?: string;
  featuredCategories?: readonly string[];
}

const DEVS_DASHBOARD: NoteDashboardOptions = {
  viewType: VIEW_TYPE, title: "Devs", singular: "Devs", icon: ICON,
  folder: () => DEVS_FOLDER, featuredCategories: FEATURED_CATEGORIES
};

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
  parentPath?: string;
}

interface NoteEdit {
  file: TFile;
  key: DevsProperty;
  before: PropertySnapshot;
  after: PropertySnapshot;
}

class DevsView extends ItemView {
  private notes: TFile[] = [];
  private groups: CategoryGroup[] = [];
  private category = "";
  private categoriesOpen = true;
  private categoriesExpanded = false;
  private selectedCategoryLabel = "";
  private visibleLimit = PAGE_SIZE;
  private collapsedBranches = new Set<string>();
  private collapsedFilterBranches = new Set<string>();
  private sort: (typeof SORT_OPTIONS)[number][0] = "recent";
  private dragged?: DashboardNote;
  private search!: HTMLInputElement;
  private clearSearchButton!: HTMLButtonElement;
  private categories!: HTMLElement;
  private categorySelect!: HTMLSelectElement;
  private results!: HTMLElement;
  private list!: HTMLElement;
  private redrawRelatedLines?: () => void;
  private linkSource?: TFile;
  private linking = false;
  private editQueue = Promise.resolve();
  private pendingEdits = 0;
  private lastEdit: NoteEdit[] = [];
  private undoButton!: HTMLButtonElement;
  private add!: HTMLButtonElement;

  constructor(leaf: WorkspaceLeaf, private options: NoteDashboardOptions, private aliasPreferences: DashboardAliasPreferences, private settingsReady: Promise<void>) {
    super(leaf);
  }

  getViewType(): string { return this.options.viewType; }
  getDisplayText(): string { return this.options.title; }
  getIcon(): string { return this.options.icon; }

  private noteFolders(file: TFile): string[] {
    return file.path.slice(this.options.folder().length + 1).split("/").slice(0, -1);
  }

  private inFolder(path: string): boolean {
    const folder = this.options.folder();
    return path === folder || path.startsWith(folder + "/");
  }

  async onOpen(): Promise<void> {
    await this.settingsReady;
    this.contentEl.addClass("manager-devs");
    this.register(disableDashboardTooltips(this.contentEl));
    const board = this.contentEl.createDiv({ cls: "manager-today-page" });
    const header = board.createDiv({ cls: "manager-today-header manager-devs-header" });
    header.createEl("h1", { text: this.options.title });
    const actions = header.createDiv({ cls: "manager-today-actions" });
    addDashboardAliasToggle(this.aliasPreferences, actions, board, this.getViewType());
    this.undoButton = actions.createEl("button", {
      attr: { type: "button", title: `Undo last ${this.options.title} edit`, "aria-label": `Undo last ${this.options.title} edit` }
    });
    setIcon(this.undoButton, "undo-2");
    this.undoButton.disabled = true;
    this.undoButton.onclick = () => void this.undoLastEdit();
    this.add = actions.createEl("button", { cls: "manager-devs-add", attr: { type: "button", "aria-label": "New note" } });
    setIcon(this.add.createSpan({ attr: { "aria-hidden": "true" } }), "plus");
    this.add.createEl("span", { cls: "manager-devs-add-label", text: "New note" });
    this.add.onclick = () => this.openNewNote();

    const layout = board.createDiv({ cls: "manager-devs-layout" });
    this.categories = layout.createEl("aside", { cls: "manager-devs-categories", attr: { "aria-label": "Filter by category" } });
    const browser = layout.createDiv({ cls: "manager-devs-browser" });
    const toolbar = browser.createDiv({ cls: "manager-devs-toolbar" });
    const searchField = toolbar.createDiv({ cls: "manager-devs-search-field" });
    setIcon(searchField.createSpan({ cls: "manager-devs-search-icon", attr: { "aria-hidden": "true" } }), "search");
    this.search = searchField.createEl("input", {
      cls: "manager-devs-search", type: "search", placeholder: `Search ${this.options.title} notes…`,
      attr: { "aria-label": `Search ${this.options.title} notes`, "aria-description": "Separate alternative keywords with a comma." }
    });
    const updateSearch = () => {
      this.visibleLimit = PAGE_SIZE;
      this.collapsedFilterBranches.clear();
      this.renderList();
    };
    this.search.oninput = updateSearch;
    this.clearSearchButton = searchField.createEl("button", {
      cls: "manager-devs-search-clear", attr: { type: "button", "aria-label": "Clear search" }
    });
    setIcon(this.clearSearchButton, "x");
    this.clearSearchButton.onclick = () => {
      this.search.value = "";
      updateSearch();
      this.search.focus();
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
    const results = browser.createDiv({ cls: "manager-devs-results" });
    this.results = results.createDiv({ cls: "manager-today-section-header manager-devs-results-title", attr: { "aria-live": "polite" } });
    this.list = results.createDiv({ cls: "manager-devs-list" });
    const resizeObserver = new ResizeObserver(() => this.redrawRelatedLines?.());
    resizeObserver.observe(this.list);
    this.register(() => resizeObserver.disconnect());
    this.refresh();

    const refreshPath = (file: TAbstractFile) => { if (this.inFolder(file.path)) this.refresh(); };
    this.registerEvent(this.app.vault.on("create", refreshPath));
    this.registerEvent(this.app.vault.on("delete", refreshPath));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (this.inFolder(file.path) || this.inFolder(oldPath)) this.refresh();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", file => {
      if (!this.inFolder(file.path)) return;
      this.renderList();
    }));
  }

  private openNewNote(): void {
    const modal = new Modal(this.app);
    modal.setTitle(`New ${this.options.singular} note`);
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
        const root = this.app.vault.getAbstractFileByPath(this.options.folder());
        if (!(root instanceof TFolder)) throw new Error(`The ${this.options.title} folder could not be found.`);
        const path = `${root.path}/${filename}`;
        if (root.children.some(child => child.name.toLowerCase() === filename.toLowerCase())) {
          throw new Error(`A note with that name already exists in the ${this.options.title} folder.`);
        }
        const value = category.value.trim();
        const properties = {
          ...(this.options.noteType ? { type: this.options.noteType, title: filename.slice(0, -3) } : {}),
          ...(value ? { category: [value] } : {})
        };
        const content = Object.keys(properties).length ? `---\n${stringifyYaml(properties).trimEnd()}\n---\n` : "";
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
        new Notice(`Note created. Open it from the ${this.options.title} folder.`);
      }
    };
  }

  private refresh(): void {
    const root = this.app.vault.getAbstractFileByPath(this.options.folder());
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
    if (this.linkSource && !this.notes.includes(this.linkSource)) this.linkSource = undefined;
    this.renderList();
  }

  private selectCategory(key: string): void {
    this.category = key;
    this.visibleLimit = PAGE_SIZE;
    this.collapsedFilterBranches.clear();
    this.renderList();
  }

  private renderList(): void {
    this.clearDrag();
    this.clearSearchButton.hidden = !this.search.value;
    const matchesSearch = devSearchMatcher(this.search.value);
    const notes: DashboardNote[] = this.notes.map(file => {
      const cache = this.app.metadataCache.getFileCache(file);
      const props = cache?.frontmatter ?? {};
      const categories = new Map(noteCategories(props.category, this.noteFolders(file)).map(label => [categoryKey(label), label]));
      const searchable = [file.path, ...metadataValues(props.title), ...metadataValues(props.aliases), ...categories.values(), ...SEARCHABLE_FIELDS.flatMap(field => metadataValues(props[field]))]
        .join(" ").toLocaleLowerCase();
      return {
        file, categories, searchable,
        categoryValues: metadataValues(props.category),
        aliases: metadataValues(props.aliases).map(alias => alias.trim()),
        related: metadataValues(props.related),
        parentPath: this.resolveParent(props.parent, file)?.path
      };
    }).sort((a, b) => b.file.stat.mtime - a.file.stat.mtime
      || a.file.basename.localeCompare(b.file.basename) || a.file.path.localeCompare(b.file.path));
    const groups = new Map<string, CategoryGroup>();
    for (const note of notes) {
      for (const [key, category] of note.categories) {
        let group = groups.get(key);
        if (!group) {
          const label = (this.options.featuredCategories ?? []).find(name => categoryKey(name) === key) ?? category;
          group = { label, count: 0 };
          groups.set(key, group);
        }
        group.value ??= note.categoryValues.find(value => categoryKey(linkLabel(value)) === key);
        group.count++;
      }
    }
    if (this.category && !groups.has(this.category)) this.category = "";
    this.selectedCategoryLabel = groups.get(this.category)?.label ?? "";
    const featured = (this.options.featuredCategories ?? []).map(categoryKey);
    const ordered = [...groups].sort(([keyA, a], [keyB, b]) => {
      const rank = (key: string) => featured.includes(key) ? featured.indexOf(key) : featured.length;
      return b.count - a.count || rank(keyA) - rank(keyB) || a.label.localeCompare(b.label);
    });
    this.groups = ordered.map(([, group]) => group);
    this.renderCategories(notes.length, ordered);
    if (this.sort === "title") {
      notes.sort((a, b) => noteTitleOrder.compare(a.file.basename, b.file.basename) || a.file.path.localeCompare(b.file.path));
    }
    const matches = notes.filter(note =>
      (!this.category || note.categories.has(this.category))
      && matchesSearch(note.searchable));
    this.renderResults(treeRows(notes, matches), matches.length);
  }

  private renderCategories(total: number, ordered: [string, CategoryGroup][]): void {
    const focused = this.categories.contains(this.categories.ownerDocument.activeElement);
    this.categories.empty();
    const options = createSidebarSection(this.categories, "Categories", this.categoriesOpen,
      open => { this.categoriesOpen = open; }, this.selectedCategoryLabel);
    const topKeys = new Set(ordered.slice(0, SIDEBAR_FILTER_LIMIT).map(([key]) => key));
    this.categorySelect.empty();
    for (const [key, group] of [["", { label: "All notes", count: total }] as const, ...ordered]) {
      const { label, count } = group;
      const active = key === this.category;
      this.categorySelect.createEl("option", { text: `${label} (${count})`, value: key });
      if (key && !active && !this.categoriesExpanded && !topKeys.has(key)) continue;
      const button = options.createEl("button", {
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
    }
    if (ordered.length > SIDEBAR_FILTER_LIMIT) {
      addSidebarMore(options, "categories", this.categoriesExpanded, () => {
        this.categoriesExpanded = !this.categoriesExpanded;
        this.renderCategories(total, ordered);
        this.categories.querySelector<HTMLButtonElement>(".manager-sidebar-more")?.focus();
      });
    }
    this.categorySelect.value = this.category;
  }

  private renderResults(notes: TreeRow<DashboardNote>[], matchCount: number): void {
    this.redrawRelatedLines = undefined;
    this.results.empty();
    this.results.createEl("h2", { cls: "manager-dashboard-heading", text: this.selectedCategoryLabel || "All notes" });
    this.results.createSpan({ cls: "manager-devs-muted", text: `${matchCount} ${matchCount === 1 ? "note" : "notes"}` });
    this.list.empty();
    if (!notes.length) {
      const empty = this.list.createDiv({ cls: "manager-devs-empty" });
      const filtered = this.category || this.search.value.trim();
      empty.createEl("p", { text: this.add.disabled ? `The ${this.options.title} folder could not be found.`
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
    const collapsed = this.category || this.search.value.trim() ? this.collapsedFilterBranches : this.collapsedBranches;
    const visible = visibleTreeRows(notes, collapsed);
    const nameCounts = new Map<string, number>();
    for (const { note: { file } } of notes) nameCounts.set(file.basename, (nameCounts.get(file.basename) ?? 0) + 1);
    const page = visible.slice(0, this.visibleLimit);
    for (const [index, { note, depth, hasChildren }] of page.entries()) {
      const item = rows.createEl("li");
      if (hasChildren) {
        const path = note.file.path;
        const expanded = !collapsed.has(path);
        const toggle = item.createEl("button", {
          cls: "manager-devs-tree-toggle", attr: {
            type: "button", "aria-expanded": String(expanded), "data-devs-branch": path,
            "aria-label": `${expanded ? "Collapse" : "Expand"} ${note.file.basename}`
          }
        });
        setIcon(toggle, expanded ? "chevron-down" : "chevron-right");
        if ((page[index + 1]?.depth ?? -1) > depth) {
          item.createSpan({ cls: "manager-devs-tree-guide-extension", attr: { "aria-hidden": "true" } });
        }
        toggle.onclick = () => {
          if (expanded) collapsed.add(path);
          else collapsed.delete(path);
          const hadFocus = toggle.ownerDocument.activeElement === toggle;
          this.renderResults(notes, matchCount);
          if (hadFocus) {
            this.list.querySelector<HTMLButtonElement>(`[data-devs-branch="${CSS.escape(path)}"]`)?.focus({ preventScroll: true });
          }
        };
      }
      const row = item.createEl("button", {
        cls: "manager-devs-note", attr: { type: "button", "aria-haspopup": "menu", "aria-keyshortcuts": "Shift+F10" }
      });
      if (depth) {
        item.style.setProperty("--devs-note-depth", String(depth));
        const continuingDepth = Math.min(depth, page[index + 1]?.depth ?? 0);
        item.style.setProperty("--devs-continuing-guides", String(continuingDepth));
        item.classList.add("is-devs-child");
        const parentName = note.parentPath?.split("/").pop()?.replace(/\.md$/i, "");
        if (parentName) row.setAttribute("aria-description", `Child of ${parentName}`);
      }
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
        dragged => this.reparentNote(dragged.file, note.file), "Could not set the parent.");
      setIcon(row.createSpan({ cls: "manager-devs-note-icon", attr: { "aria-hidden": "true" } }), "file-text");
      const identity = row.createSpan({ cls: "manager-devs-note-identity" });
      const heading = identity.createSpan({ cls: "manager-devs-note-heading" });
      heading.createSpan({ cls: "manager-devs-note-title", text: note.file.basename, attr: { title: note.file.basename } });
      renderDashboardAliases(identity, note.aliases);
      const categories = this.category ? [] : [...note.categories.values()];
      const folder = (nameCounts.get(note.file.basename) ?? 0) > 1
        ? this.noteFolders(note.file).join("/") || this.options.title : "";
      if (categories.length || folder) {
        const metadata = identity.createSpan({ cls: "manager-media-note-metadata" });
        for (const label of categories) metadata.createSpan({ cls: "manager-devs-category-pill", text: label });
        if (folder) metadata.createSpan({ cls: "manager-devs-muted", text: folder });
      }
      this.bindNoteActions(row, note);
      const relatedPaths = new Set<string>();
      for (const entry of note.related) {
        const related = this.resolveNoteLink(entry, note.file.path);
        if (related) relatedPaths.add(related.path);
      }
      lineRows.set(note.file.path, { item, button: row, relatedPaths, parentPath: note.parentPath });
      const link = item.createEl("button", { cls: "manager-devs-relate", attr: {
        type: "button", "aria-label": `Relate ${note.file.basename}`,
        "aria-pressed": String(this.linkSource === note.file)
      } });
      setIcon(link, "link");
      link.onclick = () => void this.selectLinkNote(note.file, link);
    }
    this.redrawRelatedLines = attachRelatedLines(body, lineRows);
    if (visible.length > this.visibleLimit) {
      const more = this.list.createEl("button", {
        cls: "manager-devs-more", text: `Show ${Math.min(PAGE_SIZE, visible.length - this.visibleLimit)} more notes`,
        attr: { type: "button" }
      });
      more.onclick = () => {
        const firstNew = this.visibleLimit;
        this.visibleLimit += PAGE_SIZE;
        this.renderResults(notes, matchCount);
        this.list.querySelectorAll<HTMLButtonElement>(".manager-devs-note")[firstNew]?.focus();
      };
    }
  }

  private clearLinkSelection(): void {
    this.list.querySelector('.manager-devs-relate[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
    this.linkSource = undefined;
  }

  private async selectLinkNote(file: TFile, button: HTMLButtonElement): Promise<void> {
    if (this.linking) return;
    if (this.linkSource === file) {
      this.clearLinkSelection();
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
      this.clearLinkSelection();
    } catch (cause) {
      new Notice(cause instanceof Error ? cause.message : "Could not link the notes.");
    } finally {
      this.linking = false;
    }
  }

  private queueEdit(operation: () => Promise<void>): Promise<void> {
    this.pendingEdits++;
    this.undoButton.disabled = true;
    const update = this.editQueue.then(operation);
    this.editQueue = update.catch(() => {});
    return update.finally(() => {
      this.pendingEdits--;
      this.undoButton.disabled = this.pendingEdits > 0 || !this.lastEdit.length;
    });
  }

  private recordEdit(operation: (changes: NoteEdit[]) => Promise<void>): Promise<void> {
    return this.queueEdit(async () => {
      const changes: NoteEdit[] = [];
      try {
        await operation(changes);
      } finally {
        if (changes.length) this.lastEdit = changes;
      }
    });
  }

  private async updateProperty(
    file: TFile, key: DevsProperty, changes: NoteEdit[], update: (properties: Record<string, unknown>) => void
  ): Promise<void> {
    if (!this.notes.includes(file)) throw new Error(`This note is no longer in the ${this.options.title} folder.`);
    let change: NoteEdit | undefined;
    await this.app.fileManager.processFrontMatter(file, properties => {
      const before = propertySnapshot(properties, key);
      update(properties);
      const after = propertySnapshot(properties, key);
      if (!sameProperty(before, after)) change = { file, key, before, after };
    });
    if (change) changes.push(change);
  }

  private async undoLastEdit(): Promise<void> {
    if (this.undoButton.disabled) return;
    await this.queueEdit(async () => {
      const remaining: NoteEdit[] = [];
      for (const change of this.lastEdit) {
        const { file, key, before, after } = change;
        try {
          if (!this.notes.includes(file)) throw new Error(`This note is no longer in the ${this.options.title} folder.`);
          const previousParent = key === "parent" ? this.resolveParent(before.value, file) : null;
          if (previousParent) await this.validateParent(file, previousParent);
          await this.app.fileManager.processFrontMatter(file, properties => {
            restoreProperty(properties, key, before, after);
          });
        } catch (cause) {
          remaining.push(change);
          const reason = cause instanceof Error ? cause.message : String(cause);
          new Notice(`Could not undo the edit to ${file.basename}. ${reason}`);
        }
      }
      this.lastEdit = remaining;
    });
  }

  private resolveParent(value: unknown, file: TFile): TFile | null {
    for (const entry of metadataValues(value)) {
      const parent = this.resolveNoteLink(entry, file.path);
      if (parent?.extension === "md" && this.inFolder(parent.path)) return parent;
    }
    return null;
  }

  private async reparentNote(child: TFile, parent: TFile): Promise<void> {
    await this.recordEdit(async changes => {
      if (!this.notes.includes(child) || !this.notes.includes(parent)) {
        throw new Error(`Both notes must still be in the ${this.options.title} folder.`);
      }
      await this.validateParent(child, parent);
      const link = this.app.fileManager.generateMarkdownLink(parent, child.path);
      await this.updateProperty(child, "parent", changes, properties => setNoteParent(properties, link));
    });
  }

  private validateParent(child: TFile, parent: TFile): Promise<void> {
    return checkParentChain(child, parent, async file => {
      const info = getFrontMatterInfo(await this.app.vault.read(file));
      const properties = info.exists ? parseYaml(info.frontmatter) : undefined;
      return this.resolveParent(properties?.parent, file);
    });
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
    await this.recordEdit(changes => this.updateProperty(file, "category", changes, properties => {
      addNoteCategory(properties, this.noteFolders(file), target);
    }));
  }

  private async linkNotes(dragged: TFile, destination: TFile): Promise<void> {
    await this.recordEdit(async changes => {
      if (!this.notes.includes(dragged) || !this.notes.includes(destination)) {
        throw new Error(`Both notes must still be in the ${this.options.title} folder.`);
      }
      const updates = [[dragged, destination], [destination, dragged]] as const;
      const links = updates.map(([file, related]) => {
        metadataEntries(this.app.metadataCache.getFileCache(file)?.frontmatter?.related, "related");
        return this.app.fileManager.generateMarkdownLink(related, file.path);
      });
      const results = await Promise.allSettled(updates.map(([file, related], index) =>
        this.updateProperty(file, "related", changes, properties => {
          addRelatedNote(properties, links[index], entry => this.resolveNoteLink(entry, file.path) === related);
        })));
      const failed = results.flatMap((result, index) => {
        if (result.status === "fulfilled") return [];
        const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
        return [`${updates[index][0].basename} (${reason})`];
      });
      if (failed.length) throw new Error(`Could not update ${failed.join(", ")}. Select the second note again to retry.`);
    });
  }

  private resolveNoteLink(entry: string, sourcePath: string): TFile | null {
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
    await this.recordEdit(changes => this.updateProperty(file, "category", changes, properties => {
      moveNoteCategory(properties, this.noteFolders(file), source, target);
    }));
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

export function registerDevsView(plugin: Plugin, aliasPreferences: DashboardAliasPreferences, settingsReady: Promise<void>): () => Promise<void> {
  return registerNoteDashboard(plugin, DEVS_DASHBOARD, "open-devs-dashboard", aliasPreferences, settingsReady);
}

export function registerNoteDashboard(plugin: Plugin, options: NoteDashboardOptions, commandId: string, aliasPreferences: DashboardAliasPreferences, settingsReady: Promise<void>): () => Promise<void> {
  const workspace = plugin.app.workspace;
  class DashboardView extends DevsView {
    getViewType(): string { return options.viewType; }
    getDisplayText(): string { return options.title; }
    getIcon(): string { return options.icon; }
  }
  plugin.registerView(options.viewType, leaf => new DashboardView(leaf, options, aliasPreferences, settingsReady));
  const pendingRestores = new WeakMap<WorkspaceLeaf, Promise<void>>();

  const savedLeaves = () => {
    const leaves: WorkspaceLeaf[] = [];
    workspace.iterateAllLeaves(leaf => {
      if (leaf.getViewState().type === options.viewType) leaves.push(leaf);
    });
    return leaves;
  };

  const restore = async (leaf: WorkspaceLeaf) => {
    const pending = pendingRestores.get(leaf);
    if (pending) return pending;
    const restoring = (async () => {
      await leaf.loadIfDeferred?.();
      if (!active || leaf.view instanceof DevsView) return;
      const state = leaf.getViewState();
      if (state.type !== options.viewType) return;
      // Reset the placeholder first so Obsidian calls the registered view factory.
      await leaf.setViewState({ type: "empty" });
      if (!active) return;
      await leaf.setViewState({ ...state, type: options.viewType });
    })();
    pendingRestores.set(leaf, restoring);
    try {
      await restoring;
    } finally {
      pendingRestores.delete(leaf);
    }
  };

  let active = true;
  plugin.register(() => { active = false; });
  workspace.onLayoutReady(() => {
    if (!active) return;
    for (const leaf of savedLeaves()) {
      if ((leaf.isDeferred && leaf !== workspace.activeLeaf) || leaf.view instanceof DevsView) continue;
      void restore(leaf).catch(error => console.error(`Could not restore ${options.title} dashboard.`, error));
    }
  });
  plugin.registerEvent(workspace.on("active-leaf-change", leaf => {
    if (!active || !leaf || leaf.getViewState().type !== options.viewType || leaf.view instanceof DevsView) return;
    void restore(leaf).catch(error => console.error(`Could not restore ${options.title} dashboard.`, error));
  }));

  const openDashboard = async () => {
    try {
      const existing = savedLeaves()[0];
      const leaf = existing ?? workspace.getLeaf(true);
      if (existing) await restore(leaf);
      else await leaf.setViewState({ type: options.viewType, active: true });
      await workspace.revealLeaf(leaf);
    } catch (error) {
      console.error(`Could not open ${options.title} dashboard.`, error);
      new Notice(`Could not open ${options.title}. See the Obsidian developer console for details.`);
    }
  };
  addDashboardRibbonIcon(plugin, options.icon, `Open ${options.title.toLowerCase()}`, () => void openDashboard());
  plugin.addCommand({ id: commandId, name: `Open ${options.title}`, icon: options.icon, callback: openDashboard });
  return openDashboard;
}
