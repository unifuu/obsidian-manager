import { addIcon, App, Component, MarkdownRenderer, Modal, Notice, Plugin, requestUrl, setIcon, TFile } from "obsidian";
import { isMediaNote } from "../media-library/matching";
import { Chapter, chaptersFromTableOfContents, ChecklistItem, initialProgress, parseProgressChecklist, syncChapterChecklist, updateProgressChecklist } from "./book-chapters";
import { completePlannedPeriod, scheduleDate, updateSchedulePeriod } from "../schedule/schedule-model";

const PROGRESS_ICON_ID = "obsidian-eve-progress-checklist";
const PROGRESS_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 1.5 1.5L7 5"/><path d="M10 6h11"/><path d="m3 12 1.5 1.5L7 11"/><path d="M10 12h11"/><path d="m3 18 1.5 1.5L7 17"/><path d="M10 18h11"/></svg>';

type Frontmatter = Record<string, unknown>;

type Episode = { number: number; title: string };
type ProgressData = { items: ChecklistItem[]; total: number };
type OpenLibraryDetails = { title?: string; table_of_contents?: unknown };
type OpenLibraryBookResponse = Record<string, { details?: OpenLibraryDetails }>;

function isGameNote(frontmatter: Frontmatter): boolean { return isMediaNote(frontmatter, "game"); }
function isMovieNote(frontmatter: Frontmatter): boolean { return isMediaNote(frontmatter, "movie"); }
function isAnimeNote(frontmatter: Frontmatter): boolean { return isMediaNote(frontmatter, "anime"); }
function isBookNote(frontmatter: Frontmatter): boolean { return isMediaNote(frontmatter, "book"); }
function supportsProgressOrStatusReset(frontmatter: Frontmatter): boolean {
  return isGameNote(frontmatter) || isMovieNote(frontmatter) || isAnimeNote(frontmatter) || isBookNote(frontmatter);
}

function frontmatterText(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return "";
  const match = first.trim().match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
  return match ? (match[2] || match[1]).trim() : first.trim();
}

function syncEpisodeChecklist(content: string, episodes: Episode[]): string {
  const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => /^##\s+Episodes\s*$/i.test(line));
  if (headingIndex < 0) {
    const entries = episodes.map((episode) => `- [ ] ${episode.number}. ${episode.title}`);
    return `${content.replace(/\s*$/, "")}${lineEnding}${lineEnding}## Episodes${lineEnding}${lineEnding}${entries.join(lineEnding)}${lineEnding}`;
  }
  const endIndex = lines.findIndex((line, index) => index > headingIndex && /^#{1,2}\s/.test(line));
  const items = parseProgressChecklist(content, "Episodes");
  const byNumber = new Map(items.map((item) => [item.number, item]));
  for (const episode of episodes) {
    const existing = byNumber.get(episode.number);
    if (existing) lines[existing.lineIndex] = `- [${existing.done ? "x" : " "}] ${episode.number}. ${episode.title}`;
  }
  const missing = episodes.filter((episode) => !byNumber.has(episode.number));
  if (missing.length) lines.splice(endIndex < 0 ? lines.length : endIndex, 0, ...missing.map((episode) => `- [ ] ${episode.number}. ${episode.title}`));
  return lines.join(lineEnding);
}

function today(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

async function requestWithRetry(options: Parameters<typeof requestUrl>[0]) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await requestUrl(options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const transient = /(?:^|\D)(429|500|502|503|504)(?:\D|$)|timeout/i.test(message);
      if (!transient || attempt === 3) throw error;
      await delay(attempt * 1500);
    }
  }
  throw new Error("Catalog request failed after retries.");
}

class ProgressModal extends Modal {
  private progress: number;
  private markdownComponent = new Component();

  constructor(
    app: App,
    private title: string,
    private cover: string,
    private sourcePath: string,
    private items: ChecklistItem[],
    initial: number,
    private total: number,
    private unit: "chapters" | "episodes",
    private onSaveProgress: (progress: number, data: ProgressData) => Promise<void>,
    private onSuspend: () => Promise<void>,
    private onRefreshItems?: () => Promise<ProgressData>,
    private refreshLabel?: "chapters" | "episodes"
  ) {
    super(app);
    this.progress = initial;
  }

  onOpen(): void {
    this.markdownComponent.load();
    this.modalEl.addClass("obsidian-eve-progress-modal");
    this.contentEl.addClass("obsidian-eve-progress-content");
    const tools = this.contentEl.createDiv({ cls: "obsidian-eve-progress-tools" });
    const suspend = tools.createEl("button", {
      cls: "obsidian-eve-progress-refresh",
      attr: { type: "button", "aria-label": "Suspend progress", title: "Suspend progress" }
    });
    setIcon(suspend, "pause");
    const refresh = this.onRefreshItems
      ? tools.createEl("button", { cls: "obsidian-eve-progress-refresh", text: "↻", attr: { type: "button", "aria-label": `Refresh ${this.refreshLabel}`, title: `Refresh ${this.refreshLabel}` } })
      : null;
    const header = this.contentEl.createDiv({ cls: "obsidian-eve-progress-header" });
    header.createDiv({ cls: "obsidian-eve-progress-title", text: this.title });
    if (this.cover) header.createEl("img", { cls: "obsidian-eve-progress-cover", attr: { src: this.cover, alt: "" } });

    const progressBar = this.contentEl.createDiv({ cls: "obsidian-eve-progress-bar-wrap" });
    const fill = progressBar.createDiv({ cls: "obsidian-eve-progress-bar-fill" });
    const percentage = progressBar.createDiv({ cls: "obsidian-eve-progress-percent" });
    const numberRow = this.contentEl.createDiv({ cls: "obsidian-eve-progress-number-row" });
    const decrement = numberRow.createEl("button", { cls: "obsidian-eve-progress-step", text: "−" });
    const readout = numberRow.createDiv({ cls: "obsidian-eve-progress-readout" });
    const input = readout.createEl("input", { type: "number", cls: "obsidian-eve-progress-input", attr: { min: "0", max: String(this.total), step: "1" } });
    readout.createSpan({ text: "/", cls: "obsidian-eve-progress-slash" });
    const totalDisplay = readout.createSpan({ text: String(this.total), cls: "obsidian-eve-progress-total" });
    const increment = numberRow.createEl("button", { cls: "obsidian-eve-progress-step", text: "+" });
    const current = this.contentEl.createDiv({ cls: "obsidian-eve-progress-current" });
    const actions = this.contentEl.createDiv({ cls: "obsidian-eve-progress-actions" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta" });

    let currentRender = 0;
    const render = () => {
      const percent = this.total ? Math.round((this.progress / this.total) * 100) : 0;
      input.value = String(this.progress);
      fill.style.width = `${percent}%`;
      percentage.setText(`${percent}%`);
      const item = this.progress > 0 ? this.items.find((chapter) => chapter.number === this.progress) : undefined;
      const version = ++currentRender;
      current.empty();
      if (item) {
        void MarkdownRenderer.render(this.app, `${this.progress}. ${item.title}`, current, this.sourcePath, this.markdownComponent)
          .catch((error) => {
            console.error("Could not render current chapter title.", error);
            if (version === currentRender) current.setText(`${this.progress}. ${item.title}`);
          });
      } else {
        current.setText(this.total
          ? `${this.unit === "episodes" ? "Episode" : "Chapter"} ${this.progress} of ${this.total}`
          : `No ${this.unit === "episodes" ? "episode" : "chapter"} count configured.`);
      }
    };
    const setProgress = (value: string | number) => {
      this.progress = Math.max(0, Math.min(this.total, Math.round(Number(value) || 0)));
      render();
    };
    decrement.addEventListener("click", () => setProgress(this.progress - 1));
    increment.addEventListener("click", () => setProgress(this.progress + 1));
    input.addEventListener("change", () => setProgress(input.value));
    refresh?.addEventListener("click", async () => {
      refresh.disabled = true;
      try {
        const data = await this.onRefreshItems!();
        this.items = data.items;
        this.total = data.total;
        input.max = String(this.total);
        totalDisplay.setText(String(this.total));
        setProgress(this.progress);
        new Notice(`${this.refreshLabel === "episodes" ? "Episode titles" : "Chapters"} updated.`);
      } catch (error) {
        console.error(error);
        new Notice(`Could not fetch ${this.refreshLabel}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        refresh.disabled = false;
      }
    });
    suspend.addEventListener("click", async () => {
      suspend.disabled = true;
      try {
        await this.onSuspend();
        this.close();
      } catch (error) {
        console.error(error);
        new Notice(`Could not suspend progress: ${error instanceof Error ? error.message : String(error)}`);
        suspend.disabled = false;
      }
    });
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        await this.onSaveProgress(this.progress, { items: this.items, total: this.total });
        this.close();
      } catch (error) {
        console.error(error);
        new Notice(`Could not save progress: ${error instanceof Error ? error.message : String(error)}`);
        save.disabled = false;
      }
    });
    render();
  }

  onClose(): void {
    this.markdownComponent.unload();
    this.contentEl.empty();
  }
}

class ReplayModal extends Modal {
  private start: HTMLInputElement | undefined;
  private target: HTMLInputElement | undefined;

  constructor(
    app: App, private title: string, private initialStart: string, private initialTarget: string | undefined,
    private savePlan: (start: string, target?: string) => Promise<void>,
    private finishReplay: (start: string, target?: string) => Promise<void>
  ) { super(app); }

  onOpen(): void {
    this.modalEl.addClass("obsidian-eve-progress-modal");
    this.contentEl.addClass("obsidian-eve-progress-content");
    this.contentEl.createEl("h2", { text: `Replay ${this.title}` });
    this.contentEl.createEl("p", { text: "Your first completion date is retained. Finishing this replay saves its actual dates to history." });
    const field = (label: string, value: string) => {
      const row = this.contentEl.createEl("label", { cls: "manager-schedule-modal-field" });
      row.createSpan({ text: label });
      return row.createEl("input", { type: "date", value });
    };
    this.start = field("Start date", this.initialStart);
    this.target = field("Target date (optional)", this.initialTarget ?? "");
    const actions = this.contentEl.createDiv({ cls: "manager-schedule-modal-actions" });
    actions.createEl("button", { text: "Cancel" }).onclick = () => this.close();
    const save = actions.createEl("button", { text: "Save plan" });
    const finish = actions.createEl("button", { text: "Finish replay", cls: "mod-cta" });
    const values = (): { start: string; target?: string } | undefined => {
      const start = this.start?.value;
      if (!start) { new Notice("Choose a start date."); return undefined; }
      return { start, target: this.target?.value || undefined };
    };
    const submit = (action: (start: string, target?: string) => Promise<void>, button: HTMLButtonElement) => {
      const value = values();
      if (!value) return;
      save.disabled = finish.disabled = true;
      void action(value.start, value.target).then(() => this.close()).catch(error => {
        new Notice(`Could not update replay: ${error instanceof Error ? error.message : String(error)}`);
        save.disabled = finish.disabled = false;
      });
    };
    save.onclick = () => submit(this.savePlan, save);
    finish.onclick = () => submit(this.finishReplay, finish);
    this.start.focus();
  }

  onClose(): void { this.contentEl.empty(); }
}

class StatusResetModal extends Modal {
  constructor(app: App, private title: string, private cover: string, private onReset: () => Promise<void>) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("obsidian-eve-progress-modal");
    this.contentEl.addClass("obsidian-eve-progress-content");
    const header = this.contentEl.createDiv({ cls: "obsidian-eve-progress-header" });
    header.createDiv({ cls: "obsidian-eve-progress-title", text: this.title });
    if (this.cover) header.createEl("img", { cls: "obsidian-eve-progress-cover", attr: { src: this.cover, alt: "" } });
    this.contentEl.createEl("p", { text: "Reset this movie's status?" });
    const actions = this.contentEl.createDiv({ cls: "obsidian-eve-progress-actions" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    const reset = actions.createEl("button", { text: "Reset status", cls: "mod-cta" });
    reset.addEventListener("click", async () => {
      reset.disabled = true;
      try {
        await this.onReset();
        this.close();
      } catch (error) {
        console.error(error);
        new Notice(`Could not reset status: ${error instanceof Error ? error.message : String(error)}`);
        reset.disabled = false;
      }
    });
  }

  onClose(): void { this.contentEl.empty(); }
}

export class ProgressTracker {
  constructor(private app: App) {}

  register(plugin: Plugin): void {
    addIcon(PROGRESS_ICON_ID, PROGRESS_ICON_SVG);
    plugin.addCommand({
      id: "update-active-note-progress",
      icon: PROGRESS_ICON_ID,
      name: "Update progress or reset status for active media note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
        if (!(file instanceof TFile) || !supportsProgressOrStatusReset(frontmatter)) return false;
        if (!checking) void this.open(file, frontmatter);
        return true;
      }
    });
  }

  openActiveNote(): boolean {
    const file = this.app.workspace.getActiveFile();
    const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
    if (!(file instanceof TFile) || !supportsProgressOrStatusReset(frontmatter)) {
      return false;
    }
    void this.open(file, frontmatter);
    return true;
  }

  openMediaNote(file: TFile): void {
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    if (!supportsProgressOrStatusReset(frontmatter)) { new Notice("This note does not support progress tracking or status reset."); return; }
    void this.open(file, frontmatter);
  }

  private async fetchAnimeEpisodes(title: string): Promise<Episode[]> {
    try {
      const search = await requestWithRetry({ url: `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=10`, method: "GET" });
      const anime = (search.json as { data?: { mal_id?: number }[] }).data?.[0];
      if (!anime?.mal_id) throw new Error("No MyAnimeList match found.");
      const episodes: Episode[] = [];
      for (let page = 1; ; page++) {
        const response = await requestWithRetry({ url: `https://api.jikan.moe/v4/anime/${anime.mal_id}/episodes?page=${page}`, method: "GET" });
        const data = response.json as { data?: { mal_id?: number; title?: string; title_english?: string }[]; pagination?: { has_next_page?: boolean } };
        for (const episode of data.data ?? []) {
          if (episode.mal_id) episodes.push({ number: episode.mal_id, title: episode.title_english ?? episode.title ?? `Episode ${episode.mal_id}` });
        }
        if (!data.pagination?.has_next_page) break;
        await delay(500);
      }
      if (episodes.length) return episodes.sort((a, b) => a.number - b.number);
    } catch (error) {
      console.warn("Jikan episode lookup failed; falling back to MyAnimeList.", error);
    }
    return this.fetchEpisodesFromMyAnimeList(title);
  }

  private async fetchEpisodesFromMyAnimeList(title: string): Promise<Episode[]> {
    const search = await requestWithRetry({ url: `https://myanimelist.net/search/all?q=${encodeURIComponent(title)}`, method: "GET" });
    const match = search.text.match(/href="https:\/\/myanimelist\.net\/anime\/(\d+)\/([^"]+)"/);
    if (!match) throw new Error("No MyAnimeList match found.");
    const episodes: Episode[] = [];
    let url = `https://myanimelist.net/anime/${match[1]}/${match[2]}/episode`;
    const visited = new Set<string>();
    while (url && !visited.has(url)) {
      visited.add(url);
      const response = await requestWithRetry({ url, method: "GET" });
      const document = new DOMParser().parseFromString(response.text, "text/html");
      for (const cell of Array.from(document.querySelectorAll("td.episode-title"))) {
        const link = cell.querySelector('a[href*="/episode/"]');
        const number = Number(link?.getAttribute("href")?.match(/\/episode\/(\d+)/)?.[1]);
        const episodeTitle = link?.textContent?.trim();
        if (number && episodeTitle) episodes.push({ number, title: episodeTitle });
      }
      url = document.querySelector('link[rel="next"]')?.getAttribute("href") ?? "";
      await delay(500);
    }
    if (!episodes.length) throw new Error("No episodes returned by MyAnimeList.");
    return episodes.sort((a, b) => a.number - b.number);
  }

  private async syncAnimeEpisodes(file: TFile, title: string): Promise<ProgressData> {
    const episodes = await this.fetchAnimeEpisodes(title);
    if (!episodes.length) throw new Error("No episodes returned by MyAnimeList.");
    const content = await this.app.vault.read(file);
    const updated = syncEpisodeChecklist(content, episodes);
    if (updated !== content) await this.app.vault.modify(file, updated);
    await this.app.fileManager.processFrontMatter(file, (properties) => {
      properties.episodes = Math.max(Number(properties.episodes) || 0, episodes[episodes.length - 1].number);
    });
    const items = parseProgressChecklist(updated, "Episodes");
    return { items, total: Math.max(...episodes.map((episode) => episode.number)) };
  }

  private async fetchBookChapters(title: string, isbn: string): Promise<Chapter[]> {
    const cleanIsbn = isbn.replace(/[^0-9X]/gi, "");
    if (cleanIsbn) {
      const response = await requestWithRetry({
        url: `https://openlibrary.org/api/books?${new URLSearchParams({ bibkeys: `ISBN:${cleanIsbn}`, jscmd: "details", format: "json" }).toString()}`,
        method: "GET"
      });
      const details = (response.json as OpenLibraryBookResponse)[`ISBN:${cleanIsbn}`]?.details;
      const chapters = chaptersFromTableOfContents(details?.table_of_contents);
      if (chapters.length) return chapters;
    }

    const search = await requestWithRetry({
      url: `https://openlibrary.org/search.json?${new URLSearchParams({ title, limit: "10", fields: "title,edition_key" }).toString()}`,
      method: "GET"
    });
    const normalized = title.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const editions = ((search.json as { docs?: { title?: string; edition_key?: string[] }[] }).docs ?? [])
      .filter((book) => book.title?.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === normalized)
      .flatMap((book) => book.edition_key ?? [])
      .filter((edition, index, values) => values.indexOf(edition) === index)
      .slice(0, 5);
    for (const [index, edition] of editions.entries()) {
      if (index) await delay(1000);
      const editionResponse = await requestWithRetry({ url: `https://openlibrary.org/books/${edition}.json`, method: "GET" });
      const chapters = chaptersFromTableOfContents((editionResponse.json as OpenLibraryDetails).table_of_contents);
      if (chapters.length) return chapters;
    }
    throw new Error("Open Library has no numbered chapters for this book.");
  }

  private async syncBookChapters(file: TFile, title: string, isbn: string): Promise<ProgressData> {
    const chapters = await this.fetchBookChapters(title, isbn);
    const content = await this.app.vault.read(file);
    const updated = syncChapterChecklist(content, chapters);
    if (updated !== content) await this.app.vault.modify(file, updated);
    const total = chapters[chapters.length - 1].number;
    await this.app.fileManager.processFrontMatter(file, (properties) => {
      properties.chapters = total;
    });
    return { items: parseProgressChecklist(updated, "Chapters"), total };
  }

  private async open(file: TFile, frontmatter: Frontmatter): Promise<void> {
    try {
      const title = frontmatterText(frontmatter.title) || file.basename;
      if (isMovieNote(frontmatter)) {
        new StatusResetModal(this.app, title, frontmatterText(frontmatter.cover), async () => {
          await this.app.fileManager.processFrontMatter(file, (properties) => {
            properties.status = null;
          });
          new Notice("Movie status reset.");
        }).open();
        return;
      }
      if (isGameNote(frontmatter) && scheduleDate(frontmatter.finished) && frontmatter.status !== true) {
        new ReplayModal(
          this.app, title, scheduleDate(frontmatter.start) ?? today(), scheduleDate(frontmatter.target),
          (start, target) => this.saveReplayPlan(file, start, target),
          (start, target) => this.finishReplay(file, start, target)
        ).open();
        return;
      }
      const content = await this.app.vault.read(file);
      const section = isAnimeNote(frontmatter) ? "Episodes" : "Chapters";
      const items = parseProgressChecklist(content, section);
      const totalProperty = isAnimeNote(frontmatter) ? frontmatter.episodes : frontmatter.chapters;
      const configuredTotal = Number(Array.isArray(totalProperty) ? totalProperty[0] : totalProperty);
      const propertyTotal = Number.isFinite(configuredTotal) && configuredTotal > 0 ? Math.floor(configuredTotal) : 0;
      const checklistTotal = Math.max(0, ...items.map((item) => item.number));
      const total = Math.max(propertyTotal, checklistTotal);
      const cover = frontmatterText(frontmatter.cover);
      new ProgressModal(
        this.app,
        title,
        cover,
        file.path,
        items,
        initialProgress(items, frontmatter.progress, total),
        total,
        isAnimeNote(frontmatter) ? "episodes" : "chapters",
        async (progress, data) => {
          if (data.items.length) {
            const latestContent = await this.app.vault.read(file);
            if (parseProgressChecklist(latestContent, section).length !== data.items.length) {
              throw new Error(`The ${section.toLowerCase()} checklist changed while the progress window was open. Reopen it and try again.`);
            }
            const updatedContent = updateProgressChecklist(latestContent, progress, section);
            if (updatedContent !== latestContent) await this.app.vault.modify(file, updatedContent);
          }
          await this.app.fileManager.processFrontMatter(file, (properties) => {
            if (isAnimeNote(frontmatter)) properties.episodes = data.total;
            else properties.chapters = data.total;
            properties.progress = progress;
            properties.status = data.total > 0 ? progress >= data.total : false;
            if (data.total > 0 && progress >= data.total) {
              const completedOn = today();
              if (!scheduleDate(properties.finished)) properties.finished = completedOn;
              completePlannedPeriod(properties, completedOn);
            }
          });
          new Notice(`${isAnimeNote(frontmatter) ? "Watch " : ""}progress saved: ${progress}/${data.total}${isAnimeNote(frontmatter) ? " episodes" : ""}`);
        },
        async () => {
          await this.app.fileManager.processFrontMatter(file, (properties) => {
            properties.status = null;
          });
          new Notice("Progress suspended.");
        },
        isAnimeNote(frontmatter)
          ? () => this.syncAnimeEpisodes(file, title)
          : isBookNote(frontmatter)
            ? () => this.syncBookChapters(file, title, frontmatterText(frontmatter.isbn))
            : undefined,
        isAnimeNote(frontmatter) ? "episodes" : isBookNote(frontmatter) ? "chapters" : undefined
      ).open();
    } catch (error) {
      console.error(error);
      new Notice(`Could not open progress: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async saveReplayPlan(file: TFile, start: string, target?: string): Promise<void> {
    await this.app.fileManager.processFrontMatter(file, properties => updateSchedulePeriod(properties, start, target));
    new Notice("Replay plan saved.");
  }

  private async finishReplay(file: TFile, start: string, target?: string): Promise<void> {
    await this.app.fileManager.processFrontMatter(file, properties => {
      updateSchedulePeriod(properties, start, target);
      completePlannedPeriod(properties, today());
      properties.status = true;
    });
    new Notice("Replay finished. The original completion date was preserved.");
  }
}
