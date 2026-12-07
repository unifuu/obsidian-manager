import { App, ItemView, normalizePath, Notice, Plugin, setIcon, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { isGameNote } from "./matching";
import { filterLibrary, formatHours, LibraryGame, LibrarySort, LibraryStatus, librarySummary, progressPercent, STATUS_LABELS, toLibraryGame } from "./library-model";

const VIEW_TYPE = "manager-game-library";
const SORT_OPTIONS: [LibrarySort, string][] = [["title", "Title (A–Z)"], ["last-played", "Last played"], ["playtime", "Playtime"], ["released", "Release date"], ["rating", "Rating"], ["progress", "Chapter progress"]];

interface LibraryActions {
  getFolder: () => string;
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
  private entries: LibraryGame[] = [];
  private covers = new Map<string, string>();
  private query = "";
  private status: LibraryStatus | "all" = "all";
  private platform = "";
  private sort: LibrarySort = "title";
  private refreshTimer: number | undefined;
  private summaryEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private cardsEl!: HTMLElement;
  private resultEl!: HTMLElement;
  private folderMissing = false;
  private active = false;

  constructor(leaf: WorkspaceLeaf, private actions: LibraryActions) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Game Library"; }
  getIcon(): string { return "gamepad-2"; }

  async onOpen(): Promise<void> {
    this.active = true;
    this.contentEl.empty();
    this.contentEl.addClass("manager-library");
    const header = this.contentEl.createDiv({ cls: "manager-library-header" });
    const intro = header.createDiv();
    intro.createEl("h2", { text: "Game Library" });
    intro.createEl("p", { text: "Your game notes, progress and playtime." });
    const actions = header.createDiv({ cls: "manager-library-actions" });
    if (this.actions.canSync()) {
      const sync = actions.createEl("button", { text: "Sync PSN", cls: "mod-cta" });
      sync.addEventListener("click", () => this.actions.sync());
    }
    const reload = actions.createEl("button", { attr: { "aria-label": "Refresh library", title: "Refresh library" } });
    setIcon(reload, "refresh-cw");
    reload.addEventListener("click", () => this.reload());
    this.summaryEl = this.contentEl.createDiv({ cls: "manager-library-summary" });
    this.controlsEl = this.contentEl.createDiv({ cls: "manager-library-controls" });
    this.resultEl = this.contentEl.createDiv({ cls: "manager-library-results", attr: { "aria-live": "polite" } });
    this.cardsEl = this.contentEl.createDiv({ cls: "manager-library-grid" });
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

  private inScope(path: string): boolean {
    const folder = normalizePath(this.actions.getFolder().trim());
    return folder !== "" && folder !== "/" && (path === folder || path.startsWith(`${folder}/`) || folder.startsWith(`${path}/`));
  }

  private queueReload(): void {
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => { this.refreshTimer = undefined; if (this.active) this.reload(); }, 150);
  }

  private reload(): void {
    this.entries = [];
    this.covers.clear();
    const folder = sectionFolder(this.app, this.actions.getFolder());
    this.folderMissing = !folder;
    if (folder) {
      const visit = (dir: TFolder): void => {
        for (const child of dir.children) {
          if (child instanceof TFolder) visit(child);
          else if (child instanceof TFile && child.extension === "md") {
            const properties = this.app.metadataCache.getFileCache(child)?.frontmatter ?? {};
            if (!isGameNote(properties)) continue;
            this.entries.push(toLibraryGame(child.path, child.basename, properties));
            const cover = coverUrl(this.app, child, properties[this.actions.getCoverField()]);
            if (cover) this.covers.set(child.path, cover);
          }
        }
      };
      visit(folder);
    }
    const platformStillExists = this.entries.some((game) => game.platforms.includes(this.platform));
    if (!platformStillExists) this.platform = "";
    this.renderSummary();
    this.renderControls();
    this.renderCards();
  }

  private renderSummary(): void {
    this.summaryEl.empty();
    const summary = librarySummary(this.entries);
    const grid = this.summaryEl.createDiv({ cls: "manager-library-metrics" });
    for (const [label, value, detail] of [
      ["Games", String(summary.total), `${summary.counts["not-started"]} not started`],
      ["Playing", String(summary.counts.playing), `${summary.counts["on-hold"]} on hold`],
      ["Completed", `${summary.completion}%`, `${summary.counts.completed} games`],
      ["Total playtime", formatHours(summary.hours), `${summary.tracked} games with playtime`]
    ]) {
      const metric = grid.createDiv({ cls: "manager-library-metric" });
      metric.createDiv({ text: label, cls: "manager-library-metric-label" });
      metric.createDiv({ text: value, cls: "manager-library-metric-value" });
      metric.createDiv({ text: detail, cls: "manager-library-muted" });
    }
    const stats = this.summaryEl.createEl("details", { cls: "manager-library-stats" });
    stats.createEl("summary", { text: "Library statistics" });
    const breakdown = stats.createDiv({ cls: "manager-library-breakdown" });
    const platforms = breakdown.createDiv();
    platforms.createEl("h4", { text: "Games by platform" });
    for (const [platform, count] of summary.platforms) {
      const row = platforms.createDiv({ cls: "manager-library-stat-row" });
      row.createSpan({ text: platform }); row.createSpan({ text: String(count) });
      const bar = platforms.createEl("progress", { attr: { max: String(Math.max(1, summary.total)), value: String(count), "aria-label": `${platform}: ${count} games` } });
      bar.addClass("manager-library-bar");
    }
    if (!summary.platforms.length) platforms.createEl("p", { text: "No platform data.", cls: "manager-library-muted" });
    const most = breakdown.createDiv(); most.createEl("h4", { text: "Most played" });
    for (const game of filterLibrary(this.entries, { query: "", status: "all", platform: "", sort: "playtime" }).filter((game) => game.playtime !== undefined).slice(0, 5)) {
      const row = most.createDiv({ cls: "manager-library-stat-row" });
      row.createSpan({ text: game.title }); row.createSpan({ text: formatHours(game.playtime!) });
    }
    if (!summary.tracked) most.createEl("p", { text: "No tracked playtime yet.", cls: "manager-library-muted" });
  }

  private renderControls(): void {
    const focusedSearch = this.controlsEl.querySelector("input") === this.contentEl.ownerDocument.activeElement;
    this.controlsEl.empty();
    const tabs = this.controlsEl.createDiv({ cls: "manager-library-tabs" });
    const counts = librarySummary(this.entries).counts;
    for (const [key, label] of [["all", "All"], ...Object.entries(STATUS_LABELS)] as [LibraryStatus | "all", string][]) {
      const button = tabs.createEl("button", { text: `${label} ${key === "all" ? this.entries.length : counts[key]}`, attr: { "aria-pressed": String(this.status === key) } });
      button.toggleClass("is-active", this.status === key);
      button.addEventListener("click", () => { this.status = key; for (const child of Array.from(tabs.children)) { child.toggleClass("is-active", child === button); child.setAttribute("aria-pressed", String(child === button)); } this.renderCards(); });
    }
    const filters = this.controlsEl.createDiv({ cls: "manager-library-filters" });
    const search = filters.createEl("input", { type: "search", placeholder: "Search your games…", attr: { "aria-label": "Search games" } });
    search.value = this.query;
    search.addEventListener("input", () => { this.query = search.value; this.renderCards(); });
    if (focusedSearch) search.focus();
    const platform = filters.createEl("select", { attr: { "aria-label": "Filter by platform" } });
    platform.createEl("option", { text: "All platforms", value: "" });
    const names = [...new Set(this.entries.flatMap((game) => game.platforms))].sort((a, b) => a.localeCompare(b));
    for (const name of names) platform.createEl("option", { text: name, value: name });
    platform.value = this.platform;
    platform.addEventListener("change", () => { this.platform = platform.value; this.renderCards(); });
    const sort = filters.createEl("select", { attr: { "aria-label": "Sort games" } });
    for (const [value, text] of SORT_OPTIONS) sort.createEl("option", { text, value });
    sort.value = this.sort;
    sort.addEventListener("change", () => { this.sort = sort.value as LibrarySort; this.renderCards(); });
  }

  private renderCards(): void {
    this.cardsEl.empty();
    const games = filterLibrary(this.entries, { query: this.query, status: this.status, platform: this.platform, sort: this.sort });
    this.resultEl.setText(`${games.length} of ${this.entries.length} games`);
    if (this.folderMissing || !games.length) {
      const empty = this.cardsEl.createDiv({ cls: "manager-library-empty" });
      setIcon(empty.createDiv(), "gamepad-2");
      empty.createEl("p", { text: this.folderMissing ? "Set a valid game notes folder in Manager → Game Library Sync, then refresh." : this.entries.length ? "No games match these filters." : "No game notes found in the configured folder." });
      return;
    }
    for (const game of games) this.renderCard(game);
  }

  private renderCard(game: LibraryGame): void {
    const card = this.cardsEl.createDiv({ cls: "manager-library-card" });
    const open = card.createEl("button", { cls: "manager-library-cover-button", attr: { "aria-label": `Open ${game.title}`, title: game.title } });
    const cover = this.covers.get(game.path);
    const fallback = () => { open.empty(); setIcon(open.createDiv({ cls: "manager-library-cover-placeholder" }), "gamepad-2"); };
    if (cover) {
      const image = open.createEl("img", { attr: { src: cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.addEventListener("error", fallback, { once: true });
    } else fallback();
    open.addEventListener("click", () => void this.openNote(game.path));
    const badge = card.createSpan({ cls: `manager-library-status is-${game.status}`, text: STATUS_LABELS[game.status] });
    badge.setAttribute("aria-label", `Status: ${STATUS_LABELS[game.status]}`);
    const body = card.createDiv({ cls: "manager-library-card-body" });
    const title = body.createEl("button", { cls: "manager-library-title", text: game.title, attr: { title: game.title } });
    title.addEventListener("click", () => void this.openNote(game.path));
    const info = [game.platforms.join(" · "), game.released?.slice(0, 4)].filter(Boolean).join(" · ");
    body.createDiv({ text: info || "Platform not set", cls: "manager-library-muted manager-library-platforms" });
    const metadata = body.createDiv({ cls: "manager-library-card-metadata" });
    const time = metadata.createSpan({ text: game.playtime === undefined ? "No playtime" : formatHours(game.playtime) });
    if (game.lastPlayed) time.setAttribute("title", `Last played: ${game.lastPlayed}`);
    if (game.rating) metadata.createSpan({ text: /[⭐★]/u.test(game.rating) ? game.rating : `★ ${game.rating}`, cls: "manager-library-rating" });
    if (game.lastPlayed) body.createDiv({ text: `Last played ${game.lastPlayed}`, cls: "manager-library-muted" });
    const progress = progressPercent(game);
    if (progress !== undefined) {
      body.createDiv({ text: `Chapters ${game.progress}/${game.chapters} (${progress}%)`, cls: "manager-library-muted" });
      body.createEl("progress", { cls: "manager-library-bar", attr: { value: String(progress), max: "100", "aria-label": `${game.title} chapter progress` } });
    }
    const action = body.createEl("button", { cls: "manager-library-progress-action", text: "Update progress" });
    action.addEventListener("click", () => {
      const file = this.app.vault.getAbstractFileByPath(game.path);
      if (file instanceof TFile) this.actions.openProgress(file); else this.reload();
    });
  }

  private async openNote(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) { new Notice("Game note no longer exists."); this.reload(); return; }
    // Keep the library open in its own workspace tab.
    await this.app.workspace.getLeaf(true).openFile(file);
  }
}

export function registerGameLibraryView(plugin: Plugin, actions: LibraryActions): void {
  plugin.registerView(VIEW_TYPE, (leaf) => new GameLibraryView(leaf, actions));
  const open = async (): Promise<void> => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await plugin.app.workspace.revealLeaf(leaf);
  };
  plugin.addCommand({ id: "open-game-library", name: "Game Library: Open panel", icon: "gamepad-2", callback: () => void open() });
  plugin.addRibbonIcon("gamepad-2", "Open game library", () => void open());
}
