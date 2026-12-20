import { App, Component, ItemView, Menu, Notice, Plugin, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { CATEGORIES, coverUrl, mediaFolderPaths, mediaNotes, type MediaFolderSetting } from "../media-library/library-notes";
import {
  formatHours, labelValues, progressPercent, STATUS_LABELS, toLibraryMedia,
  type LibraryItem, type LibraryStatus
} from "../media-library/library-model";
import type { MediaKind } from "../media-library/matching";
import { ScheduleDatesModal } from "../schedule/schedule-dates-modal";
import { addDashboardRibbonIcon } from "../shared/dashboard-tooltips";

import { createScheduleBoardState, ScheduleBoard, type ScheduleArtworkSpeedSetting } from "../schedule/schedule-view";
import type { TimelineColorOptions } from "../timeline/folder-colors";

const PAGE_SIZE = 50;

export interface MediaDashboardActions {
  getFolder: MediaFolderSetting;
  getCoverField: () => string;
  getTimelineColors: () => TimelineColorOptions;
  artworkSpeed: ScheduleArtworkSpeedSetting;
  openProgress: (file: TFile) => void;
  fillMetadata: (file: TFile) => Promise<void>;
}

interface MediaNote {
  file: TFile;
  entry: LibraryItem;
  aliases: string[];
  groups: string[];
  searchable: string;
}

export function createMediaNotesState() {
  return { group: "", origin: "", platformsOpen: true, originsOpen: true, dlc: "all" as "all" | "base" | "dlc", status: "all" as LibraryStatus | "all", sort: "title" as "title" | "recent", query: "", limit: PAGE_SIZE };
}

export class MediaNotesBoard extends Component {
  private readonly category;
  private notes: MediaNote[] = [];
  private missingFolder = false;
  private search!: HTMLInputElement;
  private categories!: HTMLElement;
  private mobileCategories!: HTMLSelectElement;
  private mobileOrigins?: HTMLSelectElement;
  private results!: HTMLElement;
  private list!: HTMLElement;

  constructor(
    private app: App, private container: HTMLElement, private kind: MediaKind,
    private actions: MediaDashboardActions, private state = createMediaNotesState()
  ) {
    super();
    this.category = CATEGORIES[kind];
  }

  onload(): void {
    const page = this.container;
    page.addClass("manager-devs", "manager-media-notes");
    const layout = page.createDiv({ cls: "manager-devs-layout" });
    this.categories = layout.createDiv({ cls: "manager-devs-categories" });
    const browser = layout.createDiv({ cls: "manager-devs-browser" });
    const toolbar = browser.createDiv({ cls: "manager-devs-toolbar" });
    const search = toolbar.createDiv({ cls: "manager-devs-search-field" });
    setIcon(search.createSpan({ cls: "manager-devs-search-icon", attr: { "aria-hidden": "true" } }), "search");
    this.search = search.createEl("input", {
      type: "search", cls: "manager-devs-search", placeholder: `Search ${this.category.label.toLowerCase()}…`,
      attr: { "aria-label": `Search ${this.category.label.toLowerCase()}` }
    });
    this.search.value = this.state.query;
    this.search.oninput = () => {
      this.state.query = this.search.value;
      this.resetResults();
    };
    const clear = search.createEl("button", { cls: "manager-devs-search-clear", attr: { type: "button", "aria-label": "Clear search" } });
    clear.hidden = !this.state.query;
    setIcon(clear, "x");
    this.search.addEventListener("input", () => { clear.hidden = !this.search.value; });
    clear.onclick = () => {
      this.search.value = this.state.query = "";
      clear.hidden = true;
      this.resetResults();
      this.search.focus();
    };
    this.mobileCategories = toolbar.createEl("select", {
      cls: "manager-devs-category-select", attr: { "aria-label": this.kind === "book" ? "Filter by category" : "Filter by platform" }
    });
    this.mobileCategories.onchange = () => this.selectGroup(this.mobileCategories.value);
    if (this.kind === "game") {
      const origins = this.mobileOrigins = toolbar.createEl("select", {
        cls: "manager-devs-category-select", attr: { "aria-label": "Filter by origin" }
      });
      origins.onchange = () => this.selectGroup(origins.value, "origin");
    }

    if (this.kind === "game") {
      const dlc = toolbar.createEl("select", { attr: { "aria-label": "Filter by DLC" } });
      for (const [value, text] of [["all", "Games and DLC"], ["base", "Base games"], ["dlc", "DLC only"]]) {
        dlc.createEl("option", { value, text });
      }
      dlc.value = this.state.dlc;
      dlc.onchange = () => {
        this.state.dlc = dlc.value as typeof this.state.dlc;
        this.resetResults();
      };
      const statuses = (Object.keys(STATUS_LABELS) as LibraryStatus[]).map(value => [value, this.statusLabel(value)] as const);
      this.addButtonGroup(toolbar, "manager-mindsets-status-filter", "Filter by status",
        [["all", "All"], ...statuses], this.state.status, value => { this.state.status = value; });
      this.addButtonGroup(toolbar, "manager-mindsets-sort", "Sort notes",
        [["recent", "Recent"], ["title", "A–Z"]], this.state.sort, value => { this.state.sort = value; });
    } else {
      const status = toolbar.createEl("select", { attr: { "aria-label": "Filter by status" } });
      status.createEl("option", { value: "all", text: "All statuses" });
      for (const value of Object.keys(STATUS_LABELS) as LibraryStatus[]) {
        status.createEl("option", { value, text: this.statusLabel(value) });
      }
      status.value = this.state.status;
      status.onchange = () => {
        this.state.status = status.value as typeof this.state.status;
        this.resetResults();
      };
      const sort = toolbar.createDiv({ cls: "manager-today-tabs manager-devs-sort", attr: { role: "group", "aria-label": "Sort notes" } });
      for (const [value, label] of [["title", "A–Z"], ["recent", "Recent"]] as const) {
        const button = sort.createEl("button", {
          text: label, cls: value === this.state.sort ? "is-active" : "",
          attr: { type: "button", "aria-pressed": String(value === this.state.sort) }
        });
        button.onclick = () => {
          this.state.sort = value;
          sort.querySelectorAll("button").forEach(option => {
            option.toggleClass("is-active", option === button);
            option.setAttribute("aria-pressed", String(option === button));
          });
          this.resetResults();
        };
      }
    }
    this.results = browser.createDiv({ cls: "manager-today-section-header manager-devs-results-title", attr: { "aria-live": "polite" } });
    this.list = browser.createDiv();

    const affectsFolder = (path: string) => mediaFolderPaths(this.kind, this.actions.getFolder).some(root =>
      path === root || path.startsWith(root + "/") || root.startsWith(path + "/"));
    const refreshPath = (file: { path: string }) => { if (affectsFolder(file.path)) this.refresh(); };
    this.registerEvent(this.app.vault.on("create", refreshPath));
    this.registerEvent(this.app.vault.on("delete", refreshPath));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (affectsFolder(file.path) || affectsFolder(oldPath)) this.refresh();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", refreshPath));
    this.refresh();
  }

  onunload(): void { this.container.empty(); }

  refresh(): void {
    const missing = new Set<MediaKind>();
    this.notes = Array.from(mediaNotes(this.app, this.actions.getFolder, [this.kind], missing), ({ file, properties }) => {
      const entry = toLibraryMedia(this.kind, file.path, file.basename, properties);
      const aliases = [...new Set(labelValues(properties.aliases))].filter(alias => alias !== entry.title);
      const labels = this.kind === "book" ? entry.categories ?? [] : entry.platforms;
      const groups = labels.length ? labels : [this.kind === "book" ? "Uncategorized" : "No platform"];
      const searchable = [file.path, entry.title, ...aliases, ...groups, ...entry.creators, ...entry.origins, ...labelValues(properties.tags)]
        .join(" ").toLocaleLowerCase();
      return { file, entry, aliases, groups, searchable };
    });
    this.missingFolder = missing.has(this.kind);
    if (this.state.group && !this.notes.some(note => note.groups.includes(this.state.group))) this.state.group = "";
    if (this.state.origin && !this.notes.some(note => note.entry.origins.includes(this.state.origin))) this.state.origin = "";
    this.renderGroups();
    this.renderResults();
  }

  private addButtonGroup<T extends string>(
    toolbar: HTMLElement, cls: string, label: string, options: ReadonlyArray<readonly [T, string]>,
    selected: T, select: (value: T) => void
  ): void {
    const group = toolbar.createDiv({ cls, attr: { role: "group", "aria-label": label } });
    for (const [value, text] of options) {
      const button = group.createEl("button", { text, attr: {
        type: "button", "aria-pressed": String(value === selected)
      } });
      button.onclick = () => {
        select(value);
        group.querySelectorAll("button").forEach(option => option.setAttribute("aria-pressed", String(option === button)));
        this.resetResults();
      };
    }
  }

  private statusLabel(status: LibraryStatus): string {
    return status === "playing" ? this.category.active : STATUS_LABELS[status];
  }

  private selectGroup(group: string, key: "group" | "origin" = "group"): void {
    this.state[key] = group;
    this.renderGroups();
    this.resetResults();
  }

  private resetResults(): void {
    this.state.limit = PAGE_SIZE;
    this.renderResults();
  }

  private renderGroups(): void {
    this.categories.empty();
    if (this.kind === "book") {
      this.categories.createEl("h2", { text: "Categories" });
      this.renderFilter(this.categories, this.mobileCategories, "group", "All notes", note => note.groups);
      return;
    }

    const platforms = this.filterSection("Platforms", "platformsOpen", this.state.group);
    this.renderFilter(platforms, this.mobileCategories, "group", "All platforms", note => note.groups);
    const origins = this.filterSection("Origins", "originsOpen", this.state.origin);
    if (this.mobileOrigins) {
      this.renderFilter(origins, this.mobileOrigins, "origin", "All origins", note => [...new Set(note.entry.origins)]);
    }
  }

  private filterSection(title: string, key: "platformsOpen" | "originsOpen", selected: string): HTMLElement {
    const section = this.categories.createEl("details", { cls: "manager-media-sidebar-section" });
    section.open = this.state[key];
    const summary = section.createEl("summary");
    setIcon(summary.createSpan({ cls: "manager-media-sidebar-chevron", attr: { "aria-hidden": "true" } }), "chevron-right");
    summary.createSpan({ text: title });
    if (selected) summary.createSpan({ cls: "manager-media-sidebar-selected", text: selected });
    section.ontoggle = () => {
      if (section.isConnected) this.state[key] = section.open;
    };
    return section.createDiv({ cls: "manager-media-sidebar-options" });
  }

  private renderFilter(
    container: HTMLElement, mobile: HTMLSelectElement, key: "group" | "origin",
    allLabel: string, labels: (note: MediaNote) => readonly string[]
  ): void {
    const counts = new Map<string, number>();
    for (const note of this.notes) for (const label of labels(note)) counts.set(label, (counts.get(label) ?? 0) + 1);
    const groups = [...counts].sort(([a, countA], [b, countB]) =>
      (this.kind === "game" ? countB - countA : 0) || a.localeCompare(b));
    mobile.empty();
    for (const [value, count] of [["", this.notes.length] as const, ...groups]) {
      const label = value || allLabel;
      const button = container.createEl("button", {
        cls: "manager-devs-category",
        attr: { type: "button", "aria-pressed": String(value === this.state[key]), "data-media-filter": key }
      });
      setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), !value ? "files" : key === "origin" ? "globe" : "folder-open");
      button.createSpan({ text: label });
      button.createSpan({ text: String(count) });
      button.onclick = () => {
        this.selectGroup(value, key);
        this.categories.querySelector<HTMLButtonElement>(`[data-media-filter="${key}"][aria-pressed="true"]`)?.focus();
      };
      mobile.createEl("option", { value, text: label });
    }
    mobile.value = this.state[key];
  }

  private renderResults(): void {
    const terms = this.search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const matches = this.notes.filter(note => (!this.state.group || note.groups.includes(this.state.group))
      && (!this.state.origin || note.entry.origins.includes(this.state.origin))
      && (this.state.status === "all" || note.entry.status === this.state.status)
      && (this.kind !== "game" || this.state.dlc === "all" || Boolean(note.entry.isDlc) === (this.state.dlc === "dlc"))
      && terms.every(term => note.searchable.includes(term)));
    matches.sort((a, b) => (this.state.sort === "recent" ? b.file.stat.mtime - a.file.stat.mtime : 0)
      || a.entry.title.localeCompare(b.entry.title, undefined, { numeric: true, sensitivity: "base" })
      || a.file.path.localeCompare(b.file.path));
    this.results.empty();
    this.results.createEl("h2", { text: [this.state.group, this.state.origin].filter(Boolean).join(" · ") || "All notes" });
    this.results.createSpan({ cls: "manager-devs-muted", text: `${matches.length} ${matches.length === 1 ? "note" : "notes"}` });
    this.list.empty();
    if (!matches.length) {
      this.list.createEl("p", { cls: "manager-devs-muted", text: this.missingFolder
        ? `Choose an existing ${this.category.singular} folder in Manager → Vault folders.`
        : this.notes.length ? "No notes match these filters." : `No ${this.category.singular} notes in the configured folder.` });
      return;
    }
    const list = this.list.createEl("ul", { cls: "manager-media-notes-list" });
    for (const note of matches.slice(0, this.state.limit)) this.renderNote(list, note);
    if (matches.length > this.state.limit) {
      const more = this.list.createEl("button", { text: "Show more notes", attr: { type: "button" } });
      more.onclick = () => {
        const firstNew = this.state.limit;
        this.state.limit += PAGE_SIZE;
        this.renderResults();
        this.list.querySelectorAll<HTMLButtonElement>(".manager-devs-note")[firstNew]?.focus();
      };
    }
  }

  private renderNote(list: HTMLElement, note: MediaNote): void {
    const { file, entry, aliases } = note;
    const row = list.createEl("li");
    const main = row.createDiv({ cls: "manager-media-note-main" });
    const open = main.createEl("button", { cls: "manager-devs-note", attr: { type: "button" } });
    const icon = open.createSpan({ cls: "manager-devs-note-icon", attr: { "aria-hidden": "true" } });
    const properties = this.app.metadataCache.getFileCache(file)?.frontmatter;
    const cover = coverUrl(this.app, file, properties?.[this.actions.getCoverField()]);
    if (cover) {
      icon.addClass("manager-media-note-cover");
      const image = icon.createEl("img", { attr: { alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.onerror = () => {
        icon.empty();
        icon.removeClass("manager-media-note-cover");
        setIcon(icon, this.category.icon);
      };
      image.src = cover;
    } else {
      setIcon(icon, this.category.icon);
    }
    const identity = open.createSpan({ cls: "manager-devs-note-identity" });
    const heading = identity.createSpan({ cls: "manager-devs-note-heading" });
    for (const flag of entry.originFlags) {
      heading.createSpan({ text: flag.emoji, attr: { role: "img", "aria-label": flag.label } });
    }
    heading.createSpan({ cls: "manager-devs-note-title", text: entry.title });
    const categories = this.kind === "book" && !this.state.group ? entry.categories ?? [] : [];
    if (aliases.length) {
      heading.createSpan({ cls: "manager-devs-muted manager-media-note-alias", text: aliases[0] });
    }
    if (aliases.length > 1) {
      const more = main.createEl("button", {
        cls: "manager-media-note-more-aliases",
        text: `+${aliases.length - 1}`,
        attr: { type: "button", "aria-label": `More aliases for ${entry.title}`, "aria-haspopup": "menu" }
      });
      more.onclick = () => {
        const menu = new Menu();
        for (const alias of aliases.slice(1)) {
          menu.addItem(item => item.setTitle(alias).onClick(() => open.click()));
        }
        const position = more.getBoundingClientRect();
        menu.showAtPosition({ x: position.left, y: position.bottom }, more.ownerDocument);
      };
    }
    const showPlaytime = this.kind === "game" && entry.playtime !== undefined;
    if (entry.creators.length || categories.length || showPlaytime || entry.isDlc) {
      const metadata = identity.createSpan({ cls: "manager-media-note-metadata" });
      const chip = (text: string, kind: "creator" | "playtime" | "dlc") =>
        metadata.createSpan({ cls: `manager-media-note-chip is-${kind}`, text });
      entry.creators.forEach(creator => chip(creator, "creator"));
      for (const category of categories) metadata.createSpan({ cls: "manager-devs-category-pill", text: category });
      if (showPlaytime && entry.playtime !== undefined) chip(formatHours(entry.playtime), "playtime");
      if (entry.isDlc) chip("DLC", "dlc");
    }
    open.onclick = () => void this.app.workspace.getLeaf(true).openFile(file).catch(() => new Notice("Could not open this note."));

    const details = row.createDiv({ cls: "manager-media-note-details" });
    const percent = progressPercent(entry);
    if (percent !== undefined) details.createSpan({ cls: "manager-devs-muted", text: `${percent}%`, attr: { title: "Chapter progress" } });
    details.createSpan({ cls: `manager-media-note-status manager-mindsets-status is-${entry.status}${entry.status === "completed" ? " is-done" : ""}`, text: this.statusLabel(entry.status) });
    const actions = row.createEl("button", {
      cls: "manager-media-note-actions", attr: { type: "button", "aria-label": `Actions for ${entry.title}`, "aria-haspopup": "menu" }
    });
    setIcon(actions, "ellipsis");
    actions.onclick = () => {
      const menu = new Menu();
      menu.addItem(item => item.setTitle("Update progress").setIcon("list-checks").onClick(() => this.actions.openProgress(file)));
      menu.addItem(item => item.setTitle("Manage schedule").setIcon("calendar-range").onClick(() => {
        new ScheduleDatesModal(this.app, file, entry.title, () => this.refresh()).open();
      }));
      menu.addItem(item => item.setTitle("Fill metadata").setIcon("sparkles").onClick(() => {
        void this.actions.fillMetadata(file).catch(() => new Notice("Could not fill metadata for this note."));
      }));
      const position = actions.getBoundingClientRect();
      menu.showAtPosition({ x: position.left, y: position.bottom }, actions.ownerDocument);
    };
  }
}

export function registerMediaNotesDashboard(
  plugin: Plugin, kind: MediaKind, actions: MediaDashboardActions
): (showSchedule?: boolean) => Promise<void> {
  const viewType = `manager-${kind}-notes`;
  const category = CATEGORIES[kind];
  class StandaloneMediaView extends ItemView {
    private board?: MediaNotesBoard;
    private scheduleBoard?: ScheduleBoard;
    private scheduleHost?: HTMLElement;
    private scheduleToggle?: HTMLButtonElement;
    private readonly scheduleState = createScheduleBoardState();
    private scheduleOpen = false;
    getViewType(): string { return viewType; }
    getDisplayText(): string { return category.label; }
    getIcon(): string { return category.icon; }

    async onOpen(): Promise<void> {
      const page = this.contentEl.createDiv({ cls: "manager-today-page" });
      const header = page.createDiv({ cls: "manager-today-header manager-devs-header" });
      header.createEl("h1", { text: category.label });
      this.scheduleToggle = header.createEl("button", {
        cls: "manager-media-schedule-toggle",
        attr: { type: "button", "aria-expanded": String(this.scheduleOpen) }
      });
      setIcon(this.scheduleToggle.createSpan({ attr: { "aria-hidden": "true" } }), "calendar-range");
      this.scheduleToggle.createSpan({ text: "Schedule" });
      this.scheduleToggle.onclick = () => this.showSchedule(!this.scheduleOpen);
      this.scheduleHost = page.createDiv({ cls: "manager-media-schedule" });
      this.showSchedule(this.scheduleOpen);
      this.board = this.addChild(new MediaNotesBoard(this.app, page.createDiv(), kind, actions));
    }

    showSchedule(open: boolean): void {
      this.scheduleOpen = open;
      if (!this.scheduleHost) return;
      this.scheduleHost.hidden = !open;
      this.scheduleToggle?.setAttribute("aria-expanded", String(open));
      if (open && !this.scheduleBoard) {
        this.scheduleBoard = this.addChild(new ScheduleBoard(this.app, this.scheduleHost, kind,
          actions.getFolder, actions.getCoverField, actions.getTimelineColors, this.scheduleState, actions.artworkSpeed));
      } else if (!open && this.scheduleBoard) {
        this.removeChild(this.scheduleBoard);
        this.scheduleBoard = undefined;
      }
    }

    async onClose(): Promise<void> {
      if (this.scheduleBoard) this.removeChild(this.scheduleBoard);
      this.scheduleBoard = undefined;
      this.scheduleHost = undefined;
      this.scheduleToggle = undefined;
      if (this.board) this.removeChild(this.board);
      this.board = undefined;
      this.contentEl.empty();
    }
  }
  plugin.registerView(viewType, leaf => new StandaloneMediaView(leaf));
  const open = async (showSchedule = false) => {
    const workspace = plugin.app.workspace;
    const existing = workspace.getLeavesOfType(viewType)[0];
    const leaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: viewType, active: true });
    await workspace.revealLeaf(leaf);
    if (showSchedule && leaf.view instanceof StandaloneMediaView) leaf.view.showSchedule(true);
  };
  const label = `Open ${category.label} dashboard`;
  addDashboardRibbonIcon(plugin, category.icon, `Open ${category.singular} dashboard`, () => void open());
  plugin.addCommand({ id: `open-${kind}-dashboard`, name: label, callback: () => open() });
  return open;
}
