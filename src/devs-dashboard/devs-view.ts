import { App, FuzzySuggestModal, ItemView, Modal, Notice, Plugin, setIcon, stringifyYaml, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { extractLinkPath } from "../shared/note-links";
import { categoryKey, FEATURED_CATEGORIES, linkLabel, noteCategories } from "./categories";
import { devNoteFileName } from "./new-note";
import { applyMetadataEdits, EDITABLE_FIELDS, EditableField, metadataValues } from "./note-metadata";

const VIEW_TYPE = "manager-devs";
const ROOT = "💻 Devs";
const ICON = "code-2";
const LABELS: Record<EditableField, string> = { category: "Categories", aliases: "Aliases", tags: "Tags", related: "Related notes" };
let nextLabelId = 0;

function labelControl(control: HTMLElement, text: string): void {
  const label = control.ownerDocument.createElement("span");
  label.id = `manager-devs-label-${++nextLabelId}`;
  label.hidden = true;
  label.textContent = text;
  control.insertAdjacentElement("beforebegin", label);
  control.setAttribute("aria-labelledby", label.id);
}

function inDevs(path: string): boolean { return path === ROOT || path.startsWith(ROOT + "/"); }
function relative(path: string): string { return path === ROOT ? "Devs" : path.slice(ROOT.length + 1); }
interface DashboardNote {
  file: TFile;
  categories: string[];
  searchable: string;
  relatedCount: number;
}

class DevsLinkPicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private notes: TFile[], private choose: (file: TFile) => void) {
    super(app);
    this.setPlaceholder("Find a Devs note to link…");
  }
  getItems(): TFile[] { return this.notes; }
  getItemText(file: TFile): string { return relative(file.path).replace(/\.md$/, ""); }
  onChooseItem(file: TFile): void { this.choose(file); }
}

class DevsView extends ItemView {
  private notes: TFile[] = [];
  private folders: TFolder[] = [];
  private category = "";
  private selectedCategoryLabel = "";
  private expanded = new Set<string>();
  private selected?: TFile;
  private dirty = false;
  private busy = false;
  private search!: HTMLInputElement;
  private chips!: HTMLElement;
  private list!: HTMLElement;
  private detail!: HTMLElement;
  private count!: HTMLElement;

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Devs dashboard"; }
  getIcon(): string { return ICON; }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("manager-devs");
    const board = this.contentEl.createDiv({ cls: "manager-devs-board" });
    const header = board.createDiv({ cls: "manager-devs-header" });
    const title = header.createDiv({ cls: "manager-devs-title" });
    title.createEl("h1", { text: "Devs" });
    const add = header.createEl("button", { text: "New note", attr: { type: "button" } });
    add.onclick = () => this.openNewNote();
    this.count = title.createSpan({ cls: "manager-devs-muted", attr: { "aria-live": "polite" } });
    this.search = board.createEl("input", { cls: "manager-devs-search", type: "search", placeholder: "Search notes, categories, or tags…" });
    labelControl(this.search, "Search Devs notes");
    this.search.oninput = () => this.renderList();
    this.chips = board.createDiv({ cls: "manager-devs-chips", attr: { role: "group" } });
    labelControl(this.chips, "Filter by category");
    this.detail = board.createEl("section", { cls: "manager-devs-detail", attr: { tabindex: "-1" } });
    this.list = board.createDiv({ cls: "manager-devs-list" });
    this.refresh();
    this.renderDetail();

    const refreshPath = (file: TAbstractFile) => { if (inDevs(file.path)) this.refresh(); };
    this.registerEvent(this.app.vault.on("create", refreshPath));
    this.registerEvent(this.app.vault.on("delete", refreshPath));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (inDevs(file.path) || inDevs(oldPath)) this.refresh();
      if (file === this.selected && !this.busy && !this.dirty) this.renderDetail();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", file => {
      if (!inDevs(file.path)) return;
      this.renderList();
      if (file === this.selected && !this.busy && !this.dirty) this.renderDetail();
    }));
  }

  private openNewNote(): void {
    if (this.busy) return;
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

  private properties(file: TFile): Record<string, unknown> {
    return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  }

  private refresh(): void {
    const root = this.app.vault.getAbstractFileByPath(ROOT);
    this.folders = [];
    this.notes = [];
    if (root instanceof TFolder) {
      this.folders.push(root);
      const visit = (folder: TFolder) => {
        for (const file of folder.children) {
          if (file instanceof TFolder) { this.folders.push(file); visit(file); }
          else if (file instanceof TFile && file.extension === "md") this.notes.push(file);
        }
      };
      visit(root);
    }
    this.folders.sort((a, b) => a.path.localeCompare(b.path));
    this.notes.sort((a, b) => b.stat.mtime - a.stat.mtime || a.basename.localeCompare(b.basename) || a.path.localeCompare(b.path));
    if (this.selected && !this.notes.includes(this.selected)) {
      this.selected = undefined;
      this.dirty = false;
      this.renderDetail();
    }
    this.renderList();
  }

  private renderList(): void {
    const query = this.search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const notes = this.notes.map(file => {
      const props = this.properties(file);
      const folders = relative(file.path).split("/").slice(0, -1);
      const categories = noteCategories(props.category, folders);
      const searchable = [file.path, ...categories, ...EDITABLE_FIELDS.flatMap(field => metadataValues(props[field]))]
        .join(" ").toLocaleLowerCase();
      return { file, categories, searchable, relatedCount: metadataValues(props.related).length };
    });
    const groups = new Map<string, { label: string; notes: DashboardNote[] }>();
    for (const note of notes) {
      for (const key of new Set(note.categories.map(categoryKey))) {
        let group = groups.get(key);
        if (!group) {
          const label = FEATURED_CATEGORIES.find(name => categoryKey(name) === key)
            ?? note.categories.find(name => categoryKey(name) === key)!;
          group = { label, notes: [] };
          groups.set(key, group);
        }
        group.notes.push(note);
      }
    }
    if (this.category && !groups.has(this.category)) this.category = "";
    this.selectedCategoryLabel = groups.get(this.category)?.label ?? "";
    const featured = FEATURED_CATEGORIES.map(categoryKey);
    const ordered = [...groups].sort(([keyA, a], [keyB, b]) => {
      const rank = (key: string) => featured.includes(key) ? featured.indexOf(key) : featured.length;
      return rank(keyA) - rank(keyB) || b.notes.length - a.notes.length || a.label.localeCompare(b.label);
    });
    const chipFocus = this.chips.contains(this.chips.ownerDocument.activeElement);
    this.chips.empty();
    for (const [key, name, count] of [
      ["", "All", notes.length] as const,
      ...ordered.map(([key, group]) => [key, group.label, group.notes.length] as const)
    ]) {
      const active = key === this.category;
      const chip = this.chips.createEl("button", { text: `${name} ${count}`, attr: { type: "button", "aria-pressed": String(active) } });
      if (active && chipFocus) chip.focus({ preventScroll: true });
      chip.onclick = () => {
        this.category = key;
        this.renderList();
      };
    }

    this.list.empty();
    this.count.setText(`${notes.length} ${notes.length === 1 ? "note" : "notes"} · managed by category`);
    const matches = notes.filter(note =>
      (!this.category || note.categories.some(name => categoryKey(name) === this.category))
      && query.every(term => note.searchable.includes(term)));
    if (!matches.length) {
      this.list.createEl("p", { cls: "manager-devs-muted", text: this.folders.length ? "No matching notes." : "The 💻 Devs folder could not be found." });
      return;
    }
    if (this.category) {
      this.renderCard(this.category, groups.get(this.category)!.label, matches, matches.length);
      return;
    }

    const limit = (preview: number) => query.length ? matches.length : preview;
    for (const name of FEATURED_CATEGORIES) {
      const key = categoryKey(name);
      const group = matches.filter(note => note.categories.some(category => categoryKey(category) === key));
      if (group.length) this.renderCard(key, name, group, limit(name === "Projects" ? 1 : 3));
    }
    const other = matches.filter(note => note.categories.some(category => !featured.includes(categoryKey(category))));
    if (other.length) this.renderCard("", "Other", other, limit(3), featured);
  }

  private renderCard(key: string, title: string, notes: DashboardNote[], preview: number, featured?: string[]): void {
    const card = this.list.createEl("section", { cls: "manager-devs-card" });
    card.createEl("h2", { text: `${title} · ${notes.length}` });
    const rows = card.createDiv({ cls: "manager-devs-card-notes" });
    const renderRows = () => {
      rows.empty();
      const open = this.expanded.has(key);
      for (const note of notes.slice(0, open ? notes.length : preview)) {
        const row = rows.createEl("button", { cls: "manager-devs-note", attr: {
          type: "button", "aria-pressed": String(note.file === this.selected)
        } });
        row.createSpan({ cls: "manager-devs-note-title", text: note.file.basename });
        const info = [
          ...(featured ? note.categories.filter(category => !featured.includes(categoryKey(category))) : []),
          ...(note.relatedCount ? [`${note.relatedCount} related`] : [])
        ];
        if (info.length) row.createSpan({ cls: "manager-devs-muted", text: info.join(" · ") });
        row.onclick = () => {
          if (this.busy) return;
          if (this.selected !== note.file) {
            if (this.dirty) { new Notice("Save or reset your metadata edits first."); return; }
            this.selected = note.file;
            this.renderList();
            this.renderDetail();
          }
          this.detail.focus();
        };
      }
      if (notes.length > preview) {
        const more = rows.createEl("button", { cls: "manager-devs-more", text: open ? "Show less" : `+ ${notes.length - preview} more`,
          attr: { type: "button", "aria-expanded": String(open) } });
        more.onclick = () => {
          if (open) this.expanded.delete(key);
          else this.expanded.add(key);
          renderRows();
          const focusTarget = open ? ".manager-devs-more" : `.manager-devs-note:nth-child(${preview + 1})`;
          rows.querySelector<HTMLButtonElement>(focusTarget)?.focus({ preventScroll: open });
        };
      }
    };
    renderRows();
  }

  private renderDetail(saved?: Record<string, unknown>): void {
    this.detail.empty();
    const file = this.selected;
    this.detail.hidden = !file;
    if (!file) return;
    const heading = this.detail.createDiv({ cls: "manager-devs-heading" });
    const identity = heading.createDiv();
    identity.createEl("h3", { text: file.basename });
    identity.createDiv({ cls: "manager-devs-muted", text: relative(file.parent?.path ?? ROOT) });
    const tools = heading.createDiv({ cls: "manager-devs-controls" });
    const open = tools.createEl("button", { attr: { type: "button" } });
    labelControl(open, "Open note");
    setIcon(open, "arrow-up-right");
    open.onclick = () => { void this.app.workspace.getLeaf(true).openFile(file); };

    const close = tools.createEl("button", { attr: { type: "button" } });
    labelControl(close, "Close note details");
    setIcon(close, "x");
    close.onclick = () => {
      if (this.busy) return;
      if (this.dirty) { new Notice("Save or reset your metadata edits first."); return; }
      this.selected = undefined;
      const row = this.list.querySelector<HTMLButtonElement>('.manager-devs-note[aria-pressed="true"]');
      this.list.querySelectorAll('.manager-devs-note[aria-pressed="true"]').forEach(button => button.setAttribute("aria-pressed", "false"));
      this.renderDetail();
      (row ?? this.search).focus();
    };

    const move = this.detail.createDiv({ cls: "manager-devs-controls" });
    const destination = move.createEl("select");
    labelControl(destination, "Destination folder");
    for (const folder of this.folders) destination.createEl("option", { value: folder.path, text: relative(folder.path) });
    destination.value = file.parent?.path ?? ROOT;
    const moveButton = move.createEl("button", { text: "Move note", attr: { type: "button" } });
    moveButton.onclick = () => {
      if (this.dirty) { new Notice("Save or reset your metadata edits before moving."); return; }
      const target = this.app.vault.getAbstractFileByPath(destination.value);
      if (!(target instanceof TFolder) || !inDevs(target.path)) { new Notice("Choose an existing Devs folder."); return; }
      if (target === file.parent) return;
      void this.mutate(async () => {
        const path = `${target.path}/${file.name}`;
        if (this.app.vault.getAbstractFileByPath(path)) throw new Error("That folder already contains a note with this name.");
        await this.app.fileManager.renameFile(file, path);
        new Notice("Note moved.");
      });
    };

    const props = saved ?? this.properties(file);
    const relatedLinks = metadataValues(props.related);
    if (relatedLinks.length) {
      const links = this.detail.createDiv({ cls: "manager-devs-controls", attr: { role: "group" } });
      labelControl(links, "Saved related notes");
      for (const value of relatedLinks) {
        const path = extractLinkPath(value);
        if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) continue;
        const button = links.createEl("button", { text: linkLabel(value), attr: { type: "button" } });
        button.onclick = () => { void this.app.workspace.openLinkText(path, file.path, true); };
      }
    }
    const original = {} as Record<EditableField, unknown>;
    const inputs = new Map<EditableField, HTMLTextAreaElement>();
    const initial = new Map<EditableField, string>();
    const form = this.detail.createEl("form", { cls: "manager-devs-form" });
    const link = form.createEl("button", { text: "Link a Devs note", attr: { type: "button" } });
    for (const field of EDITABLE_FIELDS) {
      original[field] = props[field];
      const group = form.createEl("label");
      group.createSpan({ text: LABELS[field] });
      const input = group.createEl("textarea", { attr: { rows: "2", placeholder: "One entry per line" } });
      const value = props[field];
      const complex = (Array.isArray(value) ? value : [value]).some(item => item != null && typeof item !== "string");
      input.value = metadataValues(value).join("\n");
      input.disabled = complex;
      if (complex) group.createSpan({ cls: "manager-devs-muted", text: "Open the note to edit this property." });
      inputs.set(field, input);
      initial.set(field, input.value);
    }
    const related = inputs.get("related")!;
    link.disabled = related.disabled;
    const actions = form.createDiv({ cls: "manager-devs-controls" });
    const save = actions.createEl("button", { cls: "mod-cta", text: "Save metadata", attr: { type: "submit" } });
    const reset = actions.createEl("button", { text: "Reset", attr: { type: "button" } });
    const changed = () => {
      const edits: Partial<Record<EditableField, string[]>> = {};
      for (const [field, input] of inputs) {
        if (!input.disabled && input.value !== initial.get(field)) edits[field] = input.value.split("\n").map(value => value.trim()).filter(Boolean);
      }
      return edits;
    };
    const update = () => {
      this.dirty = Object.keys(changed()).length > 0;
      save.disabled = !this.dirty;
      reset.disabled = !this.dirty;
    };
    form.oninput = update;
    reset.onclick = () => { if (!this.busy) { this.dirty = false; this.renderDetail(); } };
    link.onclick = () => {
      if (this.busy) return;
      new DevsLinkPicker(this.app, this.notes.filter(note => note !== file), target => {
        if (this.selected !== file || !related.isConnected || this.busy) return;
        const newLink = this.app.fileManager.generateMarkdownLink(target, file.path);
        const links = related.value.split("\n").map(value => value.trim()).filter(Boolean);
        if (links.includes(newLink)) return;
        related.value = [...links, newLink].join("\n");
        update();
      }).open();
    };
    form.onsubmit = event => {
      event.preventDefault();
      const edits = changed();
      if (!Object.keys(edits).length) return;
      void this.mutate(async () => {
        let saved: Record<string, unknown> | undefined;
        await this.app.fileManager.processFrontMatter(file, live => {
          applyMetadataEdits(live, original, edits);
          saved = { ...live };
        });
        this.dirty = false;
        new Notice("Metadata saved.");
        return saved;
      });
    };
    update();
  }

  private async mutate(operation: () => Promise<void | Record<string, unknown>>): Promise<void> {
    if (this.busy || !this.selected || !inDevs(this.selected.path)) return;
    this.busy = true;
    this.detail.inert = true;
    try {
      const saved = await operation();
      this.refresh();
      this.renderDetail(saved || undefined);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "Could not update the note.");
    } finally {
      this.busy = false;
      this.detail.inert = false;
    }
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
