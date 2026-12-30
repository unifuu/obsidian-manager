import { addDashboardRibbonIcon, disableDashboardTooltips } from "../shared/dashboard-tooltips";
import { addIcon, ItemView, Menu, Notice, Plugin, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { localDate, MediaKind } from "./matching";
import { bookCategoryGroups, completionMonthGroups, defaultLibrarySort, filterLibrary, formatHours, LibraryItem, LibrarySort, LibraryStatus, libraryStatisticsItems, librarySummary, mediaBreakdown, MEDIA_ORDER, markMovieWatched, originCounts, platformGroups, progressPercent, STATUS_LABELS, toLibraryMedia } from "./library-model";

import { renderShowcase } from "./showcase-view";
import { coverUrl, CATEGORIES, mediaFolderPaths, MediaFolderSetting, mediaNotes } from "./library-notes";
import { ScheduleDatesModal } from "../schedule/schedule-dates-modal";

const VIEW_TYPE = "manager-game-library";
const GAME_SORT_OPTIONS: [LibrarySort, string][] = [["title", "Title (A–Z)"], ["recent", "Recent"], ["last-played", "Last played"], ["playtime", "Playtime"], ["released", "Release date"], ["rating", "Rating"], ["progress", "Chapter progress"]];

type LibraryTab = MediaKind | "all";
const TAB_ORDER: LibraryTab[] = ["all", ...MEDIA_ORDER];
const ALL_CATEGORY = { label: "All media", singular: "media", icon: "library", active: "In progress" };

type Filters = { query: string; status: LibraryStatus | "all"; platform: string; sort: LibrarySort; includeDlc: boolean };
const newFilters = (tab: LibraryTab): Filters => ({ query: "", status: "playing", platform: "", sort: defaultLibrarySort(tab, "playing"), includeDlc: true });

interface LibraryActions {
  getFolder: MediaFolderSetting;
  getCoverField: () => string;
  openProgress: (file: TFile) => void;
  canSync: () => boolean;
  sync: () => void;
  syncSteam: () => void;
  importNintendo: () => void;
}

class GameLibraryView extends ItemView {
  private showcase = false;
  private groupCards = { game: false, book: false };
  private filtersExpanded = false;
  private showcasePath?: string;
  private showcaseFilters: Filters = { ...newFilters("game"), status: "completed", sort: "finished" };
  private entries: LibraryItem[] = [];
  private covers = new Map<string, string>();
  private kind: LibraryTab = "all";
  private filters: Record<LibraryTab, Filters> = { all: newFilters("all"), game: newFilters("game"), movie: newFilters("movie"), anime: newFilters("anime"), book: newFilters("book") };
  private get filter(): Filters { return this.kind === "game" && this.showcase ? this.showcaseFilters : this.filters[this.kind]; }
  private get category() { return this.kind === "all" ? ALL_CATEGORY : CATEGORIES[this.kind]; }
  private get visibleKinds(): readonly MediaKind[] { return this.kind === "all" ? MEDIA_ORDER : [this.kind]; }
  private categoryEl!: HTMLElement;
  private headerActions!: HTMLElement;
  private refreshTimer: number | undefined;
  private summaryEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private cardsEl!: HTMLElement;
  private resultEl!: HTMLElement;
  private missingFolders = new Set<MediaKind>();
  private active = false;

  constructor(leaf: WorkspaceLeaf, private actions: LibraryActions) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Library"; }
  getIcon(): string { return "library"; }

  async onOpen(): Promise<void> {
    this.active = true;
    this.contentEl.empty();
    this.contentEl.addClass("manager-library");
    this.register(disableDashboardTooltips(this.contentEl));
    const header = this.contentEl.createDiv({ cls: "manager-library-header" });
    const intro = header.createDiv();
    intro.createEl("h1", { text: "Library" });
    this.headerActions = header.createDiv({ cls: "manager-library-actions" });
    this.categoryEl = this.contentEl.createDiv({ cls: "manager-library-categories", attr: { "aria-label": "Media categories" } });
    this.summaryEl = this.contentEl.createDiv({ cls: "manager-library-summary" });
    this.controlsEl = this.contentEl.createDiv({ cls: "manager-library-controls" });
    this.resultEl = this.contentEl.createDiv({ cls: "manager-library-results", attr: { "aria-live": "polite" } });
    this.cardsEl = this.contentEl.createDiv({ cls: "manager-library-grid" });
    this.renderCategories();
    this.renderHeaderActions();
    this.reload();
    this.registerEvent(this.app.metadataCache.on("changed", (file) => { if (this.inScope(file.path)) this.queueReload(); }));
    this.registerEvent(this.app.vault.on("create", (file) => { if (this.inScope(file.path)) this.queueReload(); }));
    this.registerEvent(this.app.vault.on("delete", (file) => { if (this.inScope(file.path)) this.queueReload(); }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => { if (this.inScope(file.path) || this.inScope(oldPath)) this.queueReload(); }));
  }

  async onClose(): Promise<void> {
    this.active = false;
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.contentEl.empty();
  }

  selectCategory(kind: LibraryTab): void {
    if (this.kind === kind) return;
    this.kind = kind;
    if (!this.active) return;
    this.renderCategories();
    this.renderHeaderActions();
    this.reload();
  }

  private renderCategories(): void {
    this.categoryEl.empty();
    for (const kind of TAB_ORDER) {
      const category = kind === "all" ? ALL_CATEGORY : CATEGORIES[kind];
      const button = this.categoryEl.createEl("button", { attr: { "aria-pressed": String(this.kind === kind) } });
      button.toggleClass("is-active", this.kind === kind);
      setIcon(button.createSpan(), category.icon);
      button.createSpan({ text: kind === "all" ? "All" : kind === "game" ? "Game" : category.label });
      button.addEventListener("click", () => this.selectCategory(kind));
    }
  }

  private renderHeaderActions(): void {
    this.headerActions.empty();
    const reload = this.headerActions.createEl("button", { attr: { "aria-label": "Refresh library", title: "Refresh library" } });
    setIcon(reload, "refresh-cw");
    reload.addEventListener("click", () => this.reload());

    if (this.kind !== "game") return;
    const sync = this.headerActions.createEl("button", { attr: {
      "aria-label": "Sync", title: "Sync", "aria-haspopup": "menu"
    } });
    setIcon(sync, "cloud-download");
    sync.addEventListener("click", () => {
      const menu = new Menu();
      const canSync = this.actions.canSync();
      menu.addItem(item => item.setTitle("Steam").setIcon("manager-steam")
        .setDisabled(!canSync).onClick(() => this.actions.syncSteam()));
      menu.addItem(item => item.setTitle("PlayStation").setIcon("manager-playstation")
        .setDisabled(!canSync).onClick(() => this.actions.sync()));
      menu.addItem(item => item.setTitle("Nintendo Switch").setIcon("manager-switch")
        .onClick(() => this.actions.importNintendo()));
      const anchor = sync.getBoundingClientRect();
      menu.showAtPosition({ x: anchor.left, y: anchor.bottom }, sync.ownerDocument);
    });
  }

  private inScope(path: string): boolean {
    return this.visibleKinds.flatMap((kind) => mediaFolderPaths(kind, this.actions.getFolder)).some((folder) => path === folder || path.startsWith(`${folder}/`) || folder.startsWith(`${path}/`));
  }

  private queueReload(): void {
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => { this.refreshTimer = undefined; if (this.active) this.reload(); }, 150);
  }

  private reload(): void {
    this.entries = [];
    this.covers.clear();
    this.missingFolders.clear();
    for (const { kind, file, properties } of mediaNotes(this.app, this.actions.getFolder, this.visibleKinds, this.missingFolders)) {
      this.entries.push(toLibraryMedia(kind, file.path, file.basename, properties, file.stat.mtime));
      const cover = coverUrl(this.app, file, properties[this.actions.getCoverField()]);
      if (cover) this.covers.set(file.path, cover);
    }
    const platformStillExists = this.entries.some((game) => this.filterValues(game).includes(this.filter.platform));
    if (!platformStillExists) this.filter.platform = "";
    this.renderSummary();
    this.renderControls();
    this.renderCards();
  }

  private editMediaSchedule(item: LibraryItem): void {
    const file = this.app.vault.getAbstractFileByPath(item.path);
    if (!(file instanceof TFile)) { new Notice("Media note no longer exists."); return; }
    new ScheduleDatesModal(this.app, file, item.title, () => this.queueReload()).open();
  }

  private renderSummary(): void {
    this.summaryEl.empty();
    const statisticsItems = libraryStatisticsItems(this.entries, this.kind);
    const summary = librarySummary(statisticsItems);
    const grid = this.summaryEl.createDiv({ cls: "manager-library-metrics" });
    const isGame = this.kind === "game";
    const trackedProgress = statisticsItems.filter((entry) => progressPercent(entry) !== undefined).length;
    const rated = statisticsItems.filter((entry) => entry.ratingValue !== undefined);
    const metrics = this.kind === "all" ? [
      ["Total media", String(summary.total), `${summary.counts["not-started"]} not started`],
      ["In progress", String(summary.counts.playing), "Playing or reading"],
      ["Completed", `${summary.completion}%`, `${summary.counts.completed} completed`],
      ["On hold", String(summary.counts["on-hold"]), "All media types"]
    ] : [
      [this.category.label, String(summary.total), `${summary.counts["not-started"]} not started`],
      [this.category.active, String(summary.counts.playing), `${summary.counts["on-hold"]} on hold`],
      ["Completed", `${summary.completion}%`, `${summary.counts.completed} completed`],
      isGame ? ["Total playtime", formatHours(summary.hours), `${summary.tracked} games with playtime`]
        : this.kind === "movie" ? ["Rated movies", String(rated.length), `${summary.total - rated.length} without a numeric rating`]
        : ["Tracked progress", String(trackedProgress), `${this.kind === "anime" ? "Episode" : "Chapter"} progress available`]
    ];
    for (const [label, value, detail] of metrics) {
      const metric = grid.createDiv({ cls: "manager-library-metric" });
      metric.createDiv({ text: label, cls: "manager-library-metric-label" });
      metric.createDiv({ text: value, cls: "manager-library-metric-value" });
      metric.createDiv({ text: detail, cls: "manager-library-muted" });
    }
    if (this.kind === "all") {
      const overview = this.summaryEl.createDiv({ cls: "manager-library-overview manager-library-metrics" });
      for (const stats of mediaBreakdown(this.entries)) {
        const kind = stats.kind;
        const category = CATEGORIES[kind];
        const button = overview.createEl("button", { cls: "manager-library-metric manager-library-overview-card", attr: { "aria-label": `Open ${category.label}` } });
        const label = button.createDiv({ cls: "manager-library-overview-label manager-library-metric-label" });
        setIcon(label.createSpan(), category.icon);
        label.createSpan({ text: category.label });
        button.createDiv({ text: String(stats.total), cls: "manager-library-metric-value" });
        if (this.missingFolders.has(kind)) {
          button.createDiv({ text: "Folder not configured or missing", cls: "manager-library-muted" });
        } else {
          button.createDiv({ text: `${stats.counts.completed} completed · ${stats.counts.playing} in progress`, cls: "manager-library-muted" });
          button.createEl("progress", { cls: "manager-library-bar", attr: { value: String(stats.completion), max: "100", "aria-label": `${category.label}: ${stats.completion}% completed` } });
        }
        button.addEventListener("click", () => this.selectCategory(kind));
      }
      return;
    }
    const stats = this.summaryEl.createEl("details", { cls: "manager-library-stats" });
    stats.createEl("summary", { text: "Library statistics" });
    const breakdown = stats.createDiv({ cls: "manager-library-breakdown" });
    const renderCounts = (heading: string, counts: [string, number][], emptyMessage: string) => {
      const section = breakdown.createDiv();
      section.createEl("h4", { text: heading });
      for (const [label, count] of counts) {
        const row = section.createDiv({ cls: "manager-library-stat-row" });
        row.createSpan({ text: label });
        row.createSpan({ text: String(count) });
        section.createEl("progress", { cls: "manager-library-bar", attr: {
          max: String(Math.max(1, summary.total)), value: String(count), "aria-label": `${label}: ${count} entries`
        } });
      }
      if (!counts.length) section.createEl("p", { text: emptyMessage, cls: "manager-library-muted" });
    };
    if (isGame) renderCounts("Games by platform", summary.platforms, "No platform data.");
    renderCounts(`${this.category.label} by origin`, originCounts(statisticsItems), "No origin data.");
    const most = breakdown.createDiv();
    const ranked = filterLibrary(statisticsItems, { query: "", status: "all", platform: "", sort: isGame ? "playtime" : "rating" }).filter((game) => isGame ? game.playtime !== undefined : game.ratingValue !== undefined);
    most.createEl("h4", { text: `${isGame ? "Most played" : "Highest rated"} (${ranked.length})` });
    const rankedList = most.createDiv({ cls: "manager-library-stat-list", attr: { role: "list", tabindex: "0", "aria-label": isGame ? "Most played games" : "Highest rated media" } });
    for (const game of ranked) {
      const row = rankedList.createDiv({ cls: "manager-library-stat-row", attr: { role: "listitem" } });
      if (isGame) {
        const link = row.createEl("a", { text: game.title, cls: "manager-library-stat-link", attr: { href: "#", title: `Open ${game.title}` } });
        link.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          void this.openNote(game.path);
        });
      } else {
        row.createSpan({ text: game.title });
      }
      row.createSpan({ text: isGame ? formatHours(game.playtime!) : game.rating ?? "" });
    }
    if (!ranked.length) rankedList.createEl("p", { text: isGame ? "No tracked playtime yet." : "No ratings yet.", cls: "manager-library-muted" });
  }

  private filterValues(entry: LibraryItem): string[] { return this.kind === "game" ? entry.platforms : entry.origins; }
  private get statusLabels(): Record<LibraryStatus, string> { return { ...STATUS_LABELS, playing: this.category.active }; }

  private renderControls(): void {
    const focusedSearch = this.controlsEl.querySelector("input") === this.contentEl.ownerDocument.activeElement;
    this.controlsEl.empty();
    const tabs = this.controlsEl.createDiv({ cls: "manager-library-tabs" });
    const counts = librarySummary(this.entries).counts;
    for (const [key, label] of [["all", "All"], ...Object.entries(this.statusLabels)] as [LibraryStatus | "all", string][]) {
      const button = tabs.createEl("button", { text: `${label} ${key === "all" ? this.entries.length : counts[key]}`, attr: { "aria-pressed": String(this.filter.status === key) } });
      if (this.kind === "game" && this.showcase && key !== "completed") { button.remove(); continue; }
      button.toggleClass("is-active", this.filter.status === key);
      button.addEventListener("click", () => {
        if (this.filter.status === key) return;
        this.filter.status = key;
        this.filter.sort = defaultLibrarySort(this.kind, key);
        this.renderControls();
        this.controlsEl.querySelector<HTMLButtonElement>(".manager-library-tabs button.is-active")?.focus();
        this.renderCards();
      });
    }
    const filters = this.controlsEl.createDiv({ cls: "manager-library-filters" });
    const search = filters.createEl("input", { type: "search", placeholder: `Search ${this.category.label.toLowerCase()}…`, attr: { "aria-label": `Search ${this.category.label.toLowerCase()}` } });
    search.value = this.filter.query;
    search.addEventListener("input", () => { this.filter.query = search.value; this.renderCards(); });
    if (focusedSearch) search.focus();
    if (this.kind === "game") {
      const dlc = filters.createEl("button", { text: "Include DLC", attr: { "aria-pressed": String(this.filter.includeDlc), title: "Show or hide downloadable content" } });
      dlc.toggleClass("mod-cta", this.filter.includeDlc);
      dlc.addEventListener("click", () => {
        this.filter.includeDlc = !this.filter.includeDlc;
        dlc.setAttribute("aria-pressed", String(this.filter.includeDlc));
        dlc.toggleClass("mod-cta", this.filter.includeDlc);
        this.renderCards();
      });
    }
    const toggle = filters.createEl("button", { cls: "manager-library-filter-toggle", text: "Filters", attr: { "aria-expanded": String(this.filtersExpanded) } });
    const options = filters.createDiv({ cls: "manager-library-filter-options", attr: { role: "group", "aria-label": "Filters, sort, and layout" } });
    options.toggleClass("is-expanded", this.filtersExpanded);
    toggle.onclick = () => {
      this.filtersExpanded = !this.filtersExpanded;
      toggle.setAttribute("aria-expanded", String(this.filtersExpanded));
      options.toggleClass("is-expanded", this.filtersExpanded);
    };
    if (this.kind !== "all") {
      const field = this.kind === "game" ? "platform" : "origin";
      const platform = options.createEl("select", { attr: { "aria-label": `Filter by ${field}` } });
      platform.createEl("option", { text: `All ${field}s`, value: "" });
      const names = [...new Set(this.entries.flatMap((game) => this.filterValues(game)))].sort((a, b) => a.localeCompare(b));
      for (const name of names) platform.createEl("option", { text: name, value: name });
      platform.value = this.filter.platform;
      platform.addEventListener("change", () => { this.filter.platform = platform.value; this.renderCards(); });
    }
    if (this.kind === "game") {
      const layouts = options.createDiv({ cls: "manager-library-layouts", attr: { "aria-label": "Library layout" } });
      for (const [showcase, label, icon] of [[false, "Grid", "layout-grid"], [true, "Showcase", "gallery-horizontal"]] as const) {
        const button = layouts.createEl("button", { attr: { "aria-pressed": String(this.showcase === showcase), title: label } });
        setIcon(button.createSpan(), icon);
        button.createSpan({ text: label });
        button.toggleClass("is-active", this.showcase === showcase);
        button.addEventListener("click", () => {
          if (this.showcase === showcase) return;
          this.showcase = showcase;
          this.renderControls();
          this.renderCards();
          this.controlsEl.querySelector<HTMLButtonElement>(".manager-library-layouts .is-active")?.focus();
        });
      }
    }
    const sort = options.createEl("select", { attr: { "aria-label": `Sort ${this.category.label.toLowerCase()}` } });
    const sorts: [LibrarySort, string][] = this.filter.status === "completed" ? [["finished", "Date finished (newest first)"], ["recent", "Recent"]] : this.kind === "game" ? GAME_SORT_OPTIONS : [
      ...(this.kind === "all" ? [["type", "Media type"]] as [LibrarySort, string][] : []),
      ["title", "Title (A–Z)"], ["recent", "Recent"], ["released", "Release date"], ["rating", "Rating"], ["finished", "Date finished"],
      ...(this.kind === "movie" ? [] : [["progress", this.kind === "all" ? "Progress" : this.kind === "anime" ? "Episode progress" : "Chapter progress"] as [LibrarySort, string]])
    ];
    for (const [value, text] of sorts) sort.createEl("option", { text, value });
    sort.value = this.filter.sort;
    sort.addEventListener("change", () => { this.filter.sort = sort.value as LibrarySort; this.renderCards(); });
    const kind = this.kind;
    if (kind === "book" || (kind === "game" && !this.showcase)) {
      const group = options.createEl("button", {
        text: kind === "book" ? "Group by category" : "Group by platform",
        attr: { "aria-pressed": String(this.groupCards[kind]) }
      });
      group.toggleClass("mod-cta", this.groupCards[kind]);
      group.onclick = () => {
        const enabled = this.groupCards[kind] = !this.groupCards[kind];
        group.setAttribute("aria-pressed", String(enabled));
        group.toggleClass("mod-cta", enabled);
        this.renderCards();
      };
    }
  }

  private renderCards(): void {
    this.cardsEl.empty();
    const games = filterLibrary(this.entries, { query: this.filter.query, status: this.filter.status, platform: this.kind === "game" ? this.filter.platform : "", origin: this.kind === "game" || this.kind === "all" ? "" : this.filter.platform, sort: this.filter.sort, includeDlc: this.kind !== "game" || this.filter.includeDlc });
    this.resultEl.setText(`${games.length} of ${this.entries.length} ${this.kind === "all" ? "items" : this.category.label.toLowerCase()}`);
    if (!games.length) {
      const empty = this.cardsEl.createDiv({ cls: "manager-library-empty" });
      setIcon(empty.createDiv(), this.category.icon);
      empty.createEl("p", { text: this.missingFolders.size === this.visibleKinds.length ? "Set valid notes folders in Manager → Media Library, then refresh." : this.entries.length ? this.kind === "game" && this.showcase ? "No completed games match these filters." : "No entries match these filters." : `No ${this.category.singular} notes found in the configured folders.` });
      return;
    }
    if (this.kind === "game" && this.showcase) {
      renderShowcase(this.cardsEl, {
        items: games, selectedPath: this.showcasePath,
        cover: (game) => this.covers.get(game.path),
        bindActions: (element, game) => this.bindCardActions(element, game),
        onSelect: (path) => { this.showcasePath = path; }
      });
      return;
    }
    if (this.kind === "game" && this.groupCards.game) {
      for (const group of platformGroups(games, this.filter.platform)) this.renderGroup(group.platform ?? "Platform not set", group.items);
    } else if (this.kind === "book" && this.groupCards.book) {
      for (const group of bookCategoryGroups(games)) this.renderGroup(group.category ?? "Uncategorized", group.items);
    } else if (this.filter.status === "completed" && this.filter.sort === "finished") {
      for (const group of completionMonthGroups(games)) {
        this.renderGroup(group.month ?? "Unknown finish month", group.items);
      }
    } else {
      for (const game of games) this.renderCard(game);
    }
  }

  private renderGroup(label: string, games: LibraryItem[]): void {
    const heading = this.cardsEl.createEl("h3", { cls: "manager-library-group-heading" });
    heading.createSpan({ text: label });
    heading.createSpan({ cls: "manager-library-muted", text: String(games.length) });
    for (const game of games) this.renderCard(game);
  }

  private renderCard(game: LibraryItem): void {
    const statusLabel = game.status === "playing" ? CATEGORIES[game.kind].active : STATUS_LABELS[game.status];
    const card = this.cardsEl.createDiv({ cls: "manager-library-card", attr: {
      role: "button", tabindex: "0", "aria-label": `Open ${game.title}. ${statusLabel}${game.isDlc ? ", DLC" : ""}`, "aria-keyshortcuts": "Shift+F10"
    } });
    this.bindCardActions(card, game);
    const open = card.createDiv({ cls: "manager-library-cover-button", attr: { title: game.title } });
    const cover = this.covers.get(game.path);
    const fallback = () => { open.empty(); setIcon(open.createDiv({ cls: "manager-library-cover-placeholder" }), CATEGORIES[game.kind].icon); };
    if (cover) {
      const image = open.createEl("img", { attr: { src: cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.addEventListener("error", fallback, { once: true });
    } else fallback();
    const status = open.createSpan({ cls: `manager-library-status is-${game.status}` });
    status.setAttribute("aria-label", statusLabel);
    status.setAttribute("title", statusLabel);
    const body = card.createDiv({ cls: "manager-library-card-body" });
    const type = body.createDiv({ cls: "manager-library-item-type manager-library-muted" });
    setIcon(type.createSpan(), CATEGORIES[game.kind].icon);
    type.createSpan({ text: CATEGORIES[game.kind].label });
    if (game.originFlags.length) {
      const flags = type.createSpan({ cls: "manager-library-origin-flags" });
      for (const flag of game.originFlags) {
        flags.createSpan({ text: flag.emoji, attr: { title: flag.label, "aria-label": flag.label } });
      }
    }
    body.createSpan({ cls: "manager-library-title", text: game.title, attr: { title: game.title } });
    if (game.isDlc) {
      const details = body.createDiv({ cls: "manager-library-edition manager-library-muted" });
      details.createSpan({ cls: "manager-library-dlc-badge", text: "DLC" });
      if (game.version) details.createSpan({ text: `Ver. ${game.version}` });
    }
    const info = [game.kind === "game" ? game.platforms.join(" · ") : game.creators.join(" · "), game.released?.slice(0, 4)].filter(Boolean).join(" · ");
    if (info || game.kind === "game") body.createDiv({ text: info || "Platform not set", cls: "manager-library-muted manager-library-platforms", attr: { title: info || "Platform not set" } });
    const metadata = body.createDiv({ cls: "manager-library-card-metadata" });
    if (game.kind === "game" && game.playtime !== undefined && game.playtime > 0) {
      const time = metadata.createSpan({ text: formatHours(game.playtime) });
      time.setAttribute("title", game.lastPlayed ? `Total playtime across platforms · Last played: ${game.lastPlayed}` : "Total playtime across platforms");
    }
    if (game.rating) metadata.createSpan({ text: /[⭐★]/u.test(game.rating) ? game.rating : `★ ${game.rating}`, cls: "manager-library-rating" });
    if (game.kind === "game" && game.lastPlayed) body.createDiv({ text: `Last played ${game.lastPlayed}`, cls: "manager-library-muted" });
    if (game.finished && game.status === "completed") body.createDiv({ text: `Finished ${game.finished}`, cls: "manager-library-muted" });
    const progress = progressPercent(game);
    if (progress !== undefined) {
      const unit = game.kind === "anime" ? "Episodes" : "Chapters";
      body.createDiv({ text: `${unit} ${game.progress}/${game.kind === "anime" ? game.episodes : game.chapters} (${progress}%)`, cls: "manager-library-muted" });
      body.createEl("progress", { cls: "manager-library-bar", attr: { value: String(progress), max: "100", "aria-label": `${game.title} ${unit.toLowerCase()} progress` } });
    }
  }

  private cardMenu(game: LibraryItem): Menu {
    const menu = new Menu();
    menu.addItem((item) => item.setTitle("Open note").setIcon("file-text").onClick(() => void this.openNote(game.path)));
    menu.addItem((item) => item.setTitle("Manage schedule").setIcon("calendar-range").onClick(() => this.editMediaSchedule(game)));
    if (game.kind === "movie") {
      if (game.status !== "completed") menu.addItem((item) => item.setTitle("Mark watched").setIcon("check").onClick(() => void this.markWatched(game.path)));
    } else {
      menu.addItem((item) => item.setTitle("Update progress").setIcon("list-checks").onClick(() => {
        const file = this.app.vault.getAbstractFileByPath(game.path);
        if (file instanceof TFile) this.actions.openProgress(file);
        else { new Notice("Media note no longer exists."); this.reload(); }
      }));
    }
    return menu;
  }

  private bindCardActions(card: HTMLElement, game: LibraryItem): void {
    let holdTimer: number | undefined;
    let touchStart: { x: number; y: number } | undefined;
    let menuOpenedForGesture = false;
    const clearHold = () => {
      if (holdTimer !== undefined) window.clearTimeout(holdTimer);
      holdTimer = undefined;
      touchStart = undefined;
    };
    const openMenuAt = (x: number, y: number) => {
      if (!card.isConnected || menuOpenedForGesture) return;
      menuOpenedForGesture = true;
      this.cardMenu(game).showAtPosition({ x, y }, card.ownerDocument);
    };

    card.addEventListener("click", (event) => {
      if (menuOpenedForGesture) { event.preventDefault(); return; }
      if (event.button === 0) void this.openNote(game.path);
    });
    card.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearHold();
      openMenuAt(event.clientX, event.clientY);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        menuOpenedForGesture = false;
        const bounds = card.getBoundingClientRect();
        openMenuAt(bounds.left, bounds.top);
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) void this.openNote(game.path);
      }
    });

    // Touch devices may not emit contextmenu on long-press. Keep the gesture
    // available without blocking scrolling or opening the note on release.
    card.addEventListener("pointerdown", (event) => {
      clearHold();
      menuOpenedForGesture = false;
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const start = { x: event.clientX, y: event.clientY };
      touchStart = start;
      holdTimer = window.setTimeout(() => {
        clearHold();
        openMenuAt(start.x, start.y);
      }, 500);
    });
    card.addEventListener("pointermove", (event) => {
      if (touchStart && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 10) clearHold();
    });
    for (const eventName of ["pointerup", "pointercancel", "pointerleave"] as const) card.addEventListener(eventName, clearHold);
  }

  private async markWatched(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) { new Notice("Movie note no longer exists."); this.reload(); return; }
    try {
      await this.app.fileManager.processFrontMatter(file, (properties) => markMovieWatched(properties, localDate(new Date())));
      new Notice("Movie marked watched.");
      this.queueReload();
    } catch (error) {
      new Notice(`Could not update movie: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async openNote(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) { new Notice("Media note no longer exists."); this.reload(); return; }
    // Keep the library open in its own workspace tab.
    await this.app.workspace.getLeaf(true).openFile(file);
  }
}

export function registerGameLibraryView(plugin: Plugin, actions: LibraryActions): () => Promise<void> {
  addIcon("manager-steam", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="16" cy="8" r="5"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="17" r="3.5"/><path d="m11 15 5-2M8 13.5l3-5M2 15l6 2.5"/></svg>');
  addIcon("manager-playstation", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 21V3l5 2c2 1 3 3 3 5v2l-3-1V8M7 14l-4 1.5c-1 .4-1 1.5 0 2l4 1.5m6-4 4-1.5 4 1.5c1 .4 1 1.5 0 2l-8 3"/></svg>');
  addIcon("manager-switch", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 3H8a5 5 0 0 0-5 5v8a5 5 0 0 0 5 5h2V3Z"/><path d="M14 3h2a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5h-2V3Z" fill="currentColor"/><circle cx="6.5" cy="9" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="15" r="1.3" fill="var(--background-primary)" stroke="none"/></svg>');
  plugin.registerView(VIEW_TYPE, (leaf) => new GameLibraryView(leaf, actions));
  const open = async (kind?: MediaKind): Promise<void> => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    if (kind && leaf.view instanceof GameLibraryView) leaf.view.selectCategory(kind);
    await plugin.app.workspace.revealLeaf(leaf);
  };
  plugin.addCommand({ id: "open-game-library", name: "Game Library: Open panel", icon: "gamepad-2", callback: () => void open("game") });
  plugin.addCommand({ id: "open-media-library", name: "Library: Open panel", icon: "library", callback: () => void open() });
  addDashboardRibbonIcon(plugin, "library", "Open library", () => void open());
  return () => open();
}
