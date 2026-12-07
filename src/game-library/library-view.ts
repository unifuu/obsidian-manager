import { App, ItemView, normalizePath, Notice, Plugin, setIcon, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { isMediaNote, localDate, MediaKind } from "./matching";
import { filterLibrary, formatHours, LibraryItem, LibrarySort, LibraryStatus, librarySummary, mediaBreakdown, MEDIA_ORDER, markMovieWatched, originCounts, progressPercent, STATUS_LABELS, toLibraryMedia } from "./library-model";

const VIEW_TYPE = "manager-game-library";
const GAME_SORT_OPTIONS: [LibrarySort, string][] = [["title", "Title (A–Z)"], ["last-played", "Last played"], ["playtime", "Playtime"], ["released", "Release date"], ["rating", "Rating"], ["progress", "Chapter progress"]];

const CATEGORIES = {
  game: { label: "Games", singular: "game", icon: "gamepad-2", active: "Playing", defaultFolder: "Games", alternatives: [] },
  movie: { label: "Movies", singular: "movie", icon: "film", active: "Watching", defaultFolder: "Movies", alternatives: ["🎬 Movies"] },
  anime: { label: "Anime", singular: "anime", icon: "tv", active: "Watching", defaultFolder: "Animes", alternatives: ["📺 Animes", "Anime", "📺 Anime"] },
  book: { label: "Books", singular: "book", icon: "book-open", active: "Reading", defaultFolder: "Books", alternatives: ["📚 Books"] }
} as const;

type LibraryTab = MediaKind | "all";
const TAB_ORDER: LibraryTab[] = ["all", ...MEDIA_ORDER];
const ALL_CATEGORY = { label: "All media", singular: "media", icon: "library", active: "In progress" };

type Filters = { query: string; status: LibraryStatus | "all"; platform: string; sort: LibrarySort };
const newFilters = (): Filters => ({ query: "", status: "playing", platform: "", sort: "title" });

interface LibraryActions {
  getFolder: (kind: MediaKind) => string;
  getCoverField: () => string;
  openProgress: (file: TFile) => void;
  canSync: () => boolean;
  sync: () => void;
}

function sectionFolder(app: App, rawFolder: string): TFolder | null {
  if (!rawFolder.trim() || rawFolder.split(/[\\/]/).includes("..")) return null;
  const folder = app.vault.getAbstractFileByPath(normalizePath(rawFolder.trim()));
  return folder instanceof TFolder && !folder.isRoot() ? folder : null;
}

function coverUrl(app: App, file: TFile, value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return null;
  let path = first.trim().replace(/^!/, "");
  const wiki = path.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
  const markdown = path.match(/^\[[^\]]*\]\(([^)]+)\)$/);
  path = wiki?.[1] ?? markdown?.[1] ?? path;
  if (/^https?:\/\//i.test(path) || /^data:image\//i.test(path)) return path;
  if (/^[a-z]+:/i.test(path)) return null;
  const target = app.metadataCache.getFirstLinkpathDest(path, file.path);
  return target instanceof TFile ? app.vault.getResourcePath(target) : null;
}

class GameLibraryView extends ItemView {
  private entries: LibraryItem[] = [];
  private covers = new Map<string, string>();
  private kind: LibraryTab = "all";
  private filters: Record<LibraryTab, Filters> = { all: newFilters(), game: newFilters(), movie: newFilters(), anime: newFilters(), book: newFilters() };
  private get filter(): Filters { return this.filters[this.kind]; }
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
  getDisplayText(): string { return "Media Library"; }
  getIcon(): string { return "library"; }

  async onOpen(): Promise<void> {
    this.active = true;
    this.contentEl.empty();
    this.contentEl.addClass("manager-library");
    const header = this.contentEl.createDiv({ cls: "manager-library-header" });
    const intro = header.createDiv();
    intro.createEl("h2", { text: "Media Library" });
    intro.createEl("p", { text: "Your games, movies, anime, and books in one place." });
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
    if (this.kind === "game" && this.actions.canSync()) {
      const sync = this.headerActions.createEl("button", { text: "Sync PSN", cls: "mod-cta" });
      sync.addEventListener("click", () => this.actions.sync());
    }
    const reload = this.headerActions.createEl("button", { attr: { "aria-label": "Refresh library", title: "Refresh library" } });
    setIcon(reload, "refresh-cw");
    reload.addEventListener("click", () => this.reload());
  }

  private folderPaths(kind: MediaKind): string[] {
    const configured = this.actions.getFolder(kind).trim();
    if (!configured || configured.split(/[\\/]/).includes("..")) return [];
    const path = normalizePath(configured);
    if (path === "." || path === "/") return [];
    const category = CATEGORIES[kind];
    return configured === category.defaultFolder ? [path, ...category.alternatives] : [path];
  }

  private inScope(path: string): boolean {
    return this.visibleKinds.flatMap((kind) => this.folderPaths(kind)).some((folder) => path === folder || path.startsWith(`${folder}/`) || folder.startsWith(`${path}/`));
  }

  private queueReload(): void {
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => { this.refreshTimer = undefined; if (this.active) this.reload(); }, 150);
  }

  private reload(): void {
    this.entries = [];
    this.covers.clear();
    this.missingFolders.clear();
    const seen = new Set<string>();
    for (const kind of this.visibleKinds) {
      const folder = this.folderPaths(kind).map((path) => sectionFolder(this.app, path)).find((folder) => folder !== null);
      if (!folder) { this.missingFolders.add(kind); continue; }
      const visit = (dir: TFolder): void => {
        for (const child of dir.children) {
          if (child instanceof TFolder) visit(child);
          else if (child instanceof TFile && child.extension === "md") {
            const properties = this.app.metadataCache.getFileCache(child)?.frontmatter ?? {};
            if (!isMediaNote(properties, kind) || seen.has(child.path)) continue;
            seen.add(child.path);
            this.entries.push(toLibraryMedia(kind, child.path, child.basename, properties));
            const cover = coverUrl(this.app, child, properties[this.actions.getCoverField()]);
            if (cover) this.covers.set(child.path, cover);
          }
        }
      };
      visit(folder);
    }
    const platformStillExists = this.entries.some((game) => this.filterValues(game).includes(this.filter.platform));
    if (!platformStillExists) this.filter.platform = "";
    this.renderSummary();
    this.renderControls();
    this.renderCards();
  }

  private renderSummary(): void {
    this.summaryEl.empty();
    const summary = librarySummary(this.entries);
    const grid = this.summaryEl.createDiv({ cls: "manager-library-metrics" });
    const isGame = this.kind === "game";
    const trackedProgress = this.entries.filter((entry) => progressPercent(entry) !== undefined).length;
    const rated = this.entries.filter((entry) => entry.ratingValue !== undefined);
    const metrics = this.kind === "all" ? [
      ["Total media", String(summary.total), `${summary.counts["not-started"]} not started`],
      ["In progress", String(summary.counts.playing), "Playing, reading, or watching"],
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
    const platforms = breakdown.createDiv();
    platforms.createEl("h4", { text: isGame ? "Games by platform" : `${this.category.label} by origin` });
    const distribution = isGame ? summary.platforms : originCounts(this.entries);
    for (const [platform, count] of distribution) {
      const row = platforms.createDiv({ cls: "manager-library-stat-row" });
      row.createSpan({ text: platform }); row.createSpan({ text: String(count) });
      const bar = platforms.createEl("progress", { attr: { max: String(Math.max(1, summary.total)), value: String(count), "aria-label": `${platform}: ${count} entries` } });
      bar.addClass("manager-library-bar");
    }
    if (!distribution.length) platforms.createEl("p", { text: isGame ? "No platform data." : "No origin data.", cls: "manager-library-muted" });
    const most = breakdown.createDiv(); most.createEl("h4", { text: isGame ? "Most played" : "Highest rated" });
    const ranked = filterLibrary(this.entries, { query: "", status: "all", platform: "", sort: isGame ? "playtime" : "rating" }).filter((game) => isGame ? game.playtime !== undefined : game.ratingValue !== undefined).slice(0, 5);
    for (const game of ranked) {
      const row = most.createDiv({ cls: "manager-library-stat-row" });
      row.createSpan({ text: game.title }); row.createSpan({ text: isGame ? formatHours(game.playtime!) : game.rating ?? "" });
    }
    if (!ranked.length) most.createEl("p", { text: isGame ? "No tracked playtime yet." : "No ratings yet.", cls: "manager-library-muted" });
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
      button.toggleClass("is-active", this.filter.status === key);
      button.addEventListener("click", () => { this.filter.status = key; for (const child of Array.from(tabs.children)) { child.toggleClass("is-active", child === button); child.setAttribute("aria-pressed", String(child === button)); } this.renderCards(); });
    }
    const filters = this.controlsEl.createDiv({ cls: "manager-library-filters" });
    const search = filters.createEl("input", { type: "search", placeholder: `Search ${this.category.label.toLowerCase()}…`, attr: { "aria-label": `Search ${this.category.label.toLowerCase()}` } });
    search.value = this.filter.query;
    search.addEventListener("input", () => { this.filter.query = search.value; this.renderCards(); });
    if (focusedSearch) search.focus();
    if (this.kind !== "all") {
      const field = this.kind === "game" ? "platform" : "origin";
      const platform = filters.createEl("select", { attr: { "aria-label": `Filter by ${field}` } });
      platform.createEl("option", { text: `All ${field}s`, value: "" });
      const names = [...new Set(this.entries.flatMap((game) => this.filterValues(game)))].sort((a, b) => a.localeCompare(b));
      for (const name of names) platform.createEl("option", { text: name, value: name });
      platform.value = this.filter.platform;
      platform.addEventListener("change", () => { this.filter.platform = platform.value; this.renderCards(); });
    }
    const sort = filters.createEl("select", { attr: { "aria-label": `Sort ${this.category.label.toLowerCase()}` } });
    const sorts: [LibrarySort, string][] = this.kind === "game" ? GAME_SORT_OPTIONS : [
      ["title", "Title (A–Z)"], ["released", "Release date"], ["rating", "Rating"], ["finished", "Date finished"],
      ...(this.kind === "movie" ? [] : [["progress", this.kind === "all" ? "Progress" : this.kind === "anime" ? "Episode progress" : "Chapter progress"]] as [LibrarySort, string][])
    ];
    for (const [value, text] of sorts) sort.createEl("option", { text, value });
    sort.value = this.filter.sort;
    sort.addEventListener("change", () => { this.filter.sort = sort.value as LibrarySort; this.renderCards(); });
  }

  private renderCards(): void {
    this.cardsEl.empty();
    const games = filterLibrary(this.entries, { query: this.filter.query, status: this.filter.status, platform: this.kind === "game" ? this.filter.platform : "", origin: this.kind === "game" || this.kind === "all" ? "" : this.filter.platform, sort: this.filter.sort });
    this.resultEl.setText(`${games.length} of ${this.entries.length} ${this.kind === "all" ? "items" : this.category.label.toLowerCase()}`);
    if (!games.length) {
      const empty = this.cardsEl.createDiv({ cls: "manager-library-empty" });
      setIcon(empty.createDiv(), this.category.icon);
      empty.createEl("p", { text: this.missingFolders.size === this.visibleKinds.length ? "Set valid notes folders in Manager → Media Library, then refresh." : this.entries.length ? "No entries match these filters." : `No ${this.category.singular} notes found in the configured folders.` });
      return;
    }
    for (const game of games) this.renderCard(game);
  }

  private renderCard(game: LibraryItem): void {
    const statusLabel = game.status === "playing" ? CATEGORIES[game.kind].active : STATUS_LABELS[game.status];
    const card = this.cardsEl.createDiv({ cls: "manager-library-card" });
    const open = card.createEl("button", { cls: "manager-library-cover-button", attr: { "aria-label": `Open ${game.title}`, title: game.title } });
    const cover = this.covers.get(game.path);
    const fallback = () => { open.empty(); setIcon(open.createDiv({ cls: "manager-library-cover-placeholder" }), CATEGORIES[game.kind].icon); };
    if (cover) {
      const image = open.createEl("img", { attr: { src: cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.addEventListener("error", fallback, { once: true });
    } else fallback();
    open.addEventListener("click", () => void this.openNote(game.path));
    const badge = card.createSpan({ cls: `manager-library-status is-${game.status}`, text: statusLabel });
    badge.setAttribute("aria-label", `Status: ${statusLabel}`);
    const body = card.createDiv({ cls: "manager-library-card-body" });
    if (this.kind === "all") {
      const type = body.createDiv({ cls: "manager-library-item-type manager-library-muted" });
      setIcon(type.createSpan(), CATEGORIES[game.kind].icon);
      type.createSpan({ text: CATEGORIES[game.kind].label });
    }
    const title = body.createEl("button", { cls: "manager-library-title", text: game.title, attr: { title: game.title } });
    title.addEventListener("click", () => void this.openNote(game.path));
    const info = [game.kind === "game" ? game.platforms.join(" · ") : game.creators.join(" · "), game.released?.slice(0, 4)].filter(Boolean).join(" · ");
    if (info || game.kind === "game") body.createDiv({ text: info || "Platform not set", cls: "manager-library-muted manager-library-platforms" });
    if (game.kind !== "game" && game.origins.length) body.createDiv({ text: game.origins.join(" · "), cls: "manager-library-muted" });
    const metadata = body.createDiv({ cls: "manager-library-card-metadata" });
    if (game.kind === "game" && game.playtime !== undefined && game.playtime > 0) {
      const time = metadata.createSpan({ text: formatHours(game.playtime) });
      if (game.lastPlayed) time.setAttribute("title", `Last played: ${game.lastPlayed}`);
    }
    if (game.rating) metadata.createSpan({ text: /[⭐★]/u.test(game.rating) ? game.rating : `★ ${game.rating}`, cls: "manager-library-rating" });
    if (game.kind === "game" && game.lastPlayed) body.createDiv({ text: `Last played ${game.lastPlayed}`, cls: "manager-library-muted" });
    if (game.kind !== "game" && game.finished && game.status === "completed") body.createDiv({ text: `Finished ${game.finished}`, cls: "manager-library-muted" });
    const progress = progressPercent(game);
    const unit = game.kind === "anime" ? "Episodes" : "Chapters";
    if (progress !== undefined) {
      body.createDiv({ text: `${unit} ${game.progress}/${game.kind === "anime" ? game.episodes : game.chapters} (${progress}%)`, cls: "manager-library-muted" });
      body.createEl("progress", { cls: "manager-library-bar", attr: { value: String(progress), max: "100", "aria-label": `${game.title} ${unit.toLowerCase()} progress` } });
    }
    if (game.kind === "movie") {
      const watched = game.status === "completed";
      const action = body.createEl("button", { cls: "manager-library-progress-action", text: watched ? "Open note" : "Mark watched" });
      action.addEventListener("click", () => {
        if (watched) void this.openNote(game.path);
        else { action.disabled = true; void this.markWatched(game.path).finally(() => { action.disabled = false; }); }
      });
      return;
    }
    const action = body.createEl("button", { cls: "manager-library-progress-action", text: "Update progress" });
    action.addEventListener("click", () => {
      const file = this.app.vault.getAbstractFileByPath(game.path);
      if (file instanceof TFile) this.actions.openProgress(file); else this.reload();
    });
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

export function registerGameLibraryView(plugin: Plugin, actions: LibraryActions): void {
  plugin.registerView(VIEW_TYPE, (leaf) => new GameLibraryView(leaf, actions));
  const open = async (kind?: MediaKind): Promise<void> => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    if (kind && leaf.view instanceof GameLibraryView) leaf.view.selectCategory(kind);
    await plugin.app.workspace.revealLeaf(leaf);
  };
  plugin.addCommand({ id: "open-game-library", name: "Game Library: Open panel", icon: "gamepad-2", callback: () => void open("game") });
  plugin.addCommand({ id: "open-media-library", name: "Media Library: Open panel", icon: "library", callback: () => void open() });
  plugin.addRibbonIcon("library", "Open media library", () => void open());
}
