import { App, getFrontMatterInfo, Modal, Notice, TFile } from "obsidian";

import { appendPlannerTasks } from "./today-model";
import { EXPENSE_PROPERTY, readExpense, writeExpense } from "./daily-expense";

export interface Activity {
  property: string;
  emoji: string;
  label: string;
  color: string;
}

export interface ActivitySettings {
  activities: Activity[];
  stepMinutes: number;
}

interface ProgressPlanItem {
  file: TFile;
  title: string;
  emoji: string;
  type: "game" | "book" | "anime" | "movie";
  unit: string;
  next: number;
  total: number;
  progressText: string;
  coverUrl: string | null;
}

export const DEFAULT_ACTIVITIES: Activity[] = [];

export const DEFAULT_ACTIVITY_SETTINGS: ActivitySettings = {
  activities: DEFAULT_ACTIVITIES.map((activity) => ({ ...activity })),
  stepMinutes: 15
};

export function isDailyNote(frontmatter: Record<string, unknown>): boolean {
  const values = Array.isArray(frontmatter.type) ? frontmatter.type : [frontmatter.type];
  return values.some((value) => typeof value === "string" && value.trim().replace(/^\[\[|\]\]$/g, "").split("|")[0].trim() === "🗓️");
}

export function readMinutes(value: unknown): number {
  const minutes = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 0;
}

function validColor(color: string): boolean {
  return typeof color === "string" && CSS.supports("color", color);
}

function frontmatterValues(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim().replace(/^\[\[|\]\]$/g, "").split("|", 1)[0].trim());
}

function frontmatterText(value: unknown): string {
  return frontmatterValues(value)[0] ?? "";
}

function nonNegativeInteger(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const numeric = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : null;
}

function isInProgressStatus(frontmatter: Record<string, unknown>): boolean {
  return frontmatter.status === false;
}

function coverUrl(app: App, file: TFile, coverField: string): string | null {
  const value = app.metadataCache.getFileCache(file)?.frontmatter?.[coverField];
  if (typeof value !== "string") return null;
  let path = value.trim().replace(/^!/, "");
  const wikiLink = path.match(/^\[\[(.+?)\]\]$/);
  if (wikiLink) path = wikiLink[1];
  if (path.includes("|")) path = path.split("|", 1)[0];
  const markdownLink = path.match(/^!?\[.*?\]\((.+?)\)$/);
  if (markdownLink) path = markdownLink[1];
  if (!path) return null;
  if (/^(https?:|data:)/i.test(path)) return path;
  const cover = app.metadataCache.getFirstLinkpathDest(path, file.path);
  return cover instanceof TFile ? app.vault.getResourcePath(cover) : null;
}

function progressPlanItems(app: App, coverField: string): ProgressPlanItem[] {
  return app.vault.getMarkdownFiles()
    .flatMap((file) => {
      const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
      if (!isInProgressStatus(frontmatter)) return [];
      const types = frontmatterValues(frontmatter.type);
      const isAnime = types.includes("📺") || types.some((type) => /^anime$/i.test(type));
      const isBook = types.includes("📚") || types.some((type) => /^book$/i.test(type));
      const isGame = types.includes("🎮") || types.some((type) => /^game$/i.test(type));
      const isMovie = types.includes("🎬") || types.some((type) => /^movie$/i.test(type));
      if (!isGame && !isBook && !isAnime && !isMovie) return [];
      const type: ProgressPlanItem["type"] = isGame ? "game" : isBook ? "book" : isAnime ? "anime" : "movie";
      const emoji = type === "game" ? "🎮" : type === "book" ? "📚" : type === "anime" ? "📺" : "🎬";
      const unit = type === "anime" ? "Ep." : type === "movie" ? "" : "Ch.";
      const totalValue = type === "anime" ? frontmatter.episodes : type === "movie" ? undefined : frontmatter.chapters;
      const total = nonNegativeInteger(totalValue);
      const progress = type === "movie" ? null : nonNegativeInteger(frontmatter.progress);
      return [{
        file,
        title: frontmatterText(frontmatter.title) || file.basename,
        emoji,
        type,
        unit,
        next: (progress ?? 0) + 1,
        total: total ?? 0,
        progressText: progress === null || total === null ? "" : `${progress}/${total}`,
        coverUrl: coverUrl(app, file, coverField)
      }];
    })
    .sort((left, right) => {
      const typeOrder = { game: 0, book: 1, anime: 2, movie: 3 };
      return typeOrder[left.type] - typeOrder[right.type] || left.title.localeCompare(right.title);
    });
}

function progressTask(item: ProgressPlanItem): string {
  if (item.type === "movie") return `- [ ] ${item.emoji} Watch [[${item.file.basename}]]`;
  const action = item.type === "game" ? "Play" : item.type === "book" ? "Read" : "Watch";
  return `- [ ] ${item.emoji} ${action} [[${item.file.basename}]] ${item.unit} ${item.next}`;
}

export function normalizeActivitySettings(source: Partial<ActivitySettings> | null | undefined): ActivitySettings {
  const activities = Array.isArray(source?.activities) && source.activities.length
    ? source.activities
      .filter((activity) => typeof activity === "object" && activity !== null)
      .map((activity) => {
        const property = typeof activity.property === "string" ? activity.property : "";
        const label = typeof activity.label === "string" ? activity.label : "";
        return {
          property,
          emoji: typeof activity.emoji === "string" ? activity.emoji : "",
          label,
          color: typeof activity.color === "string" && validColor(activity.color) ? activity.color : "#808080"
        };
      })
      .filter((activity) => activity.property !== "📚" && activity.property !== "🎮" && activity.property !== "📺" && activity.property !== "💻")
      .filter((activity) => activity.property && activity.label)
    : DEFAULT_ACTIVITIES.map((activity) => ({ ...activity }));
  return {
    activities,
    stepMinutes: Number.isSafeInteger(source?.stepMinutes) && (source?.stepMinutes ?? 0) > 0
      ? source!.stepMinutes!
      : DEFAULT_ACTIVITY_SETTINGS.stepMinutes
  };
}

export class ActivityModal extends Modal {
  private readonly plannedProgress = new Map<string, ProgressPlanItem>();

  constructor(
    app: App,
    private readonly file: TFile,
    private readonly coverField: string,
    private readonly onSaved?: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("obsidian-eve-activity-modal");
    this.contentEl.createEl("h2", { text: this.file.basename, cls: "obsidian-eve-daily-log-date" });
    const previousExpense = readExpense(this.app.metadataCache.getFileCache(this.file)?.frontmatter?.[EXPENSE_PROPERTY]);
    const expense = this.renderExpenseInput(previousExpense);
    this.renderProgressPlanner();
    const actions = this.contentEl.createDiv({ cls: "obsidian-eve-activity-actions" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta" });
    save.addEventListener("click", async () => {
      const changed = expense.value !== (previousExpense?.toString() ?? "");
      const total = readExpense(expense.value || "0");
      if (expense.validity.badInput || total === undefined) {
        expense.focus();
        new Notice("Enter a non-negative expense total.");
        return;
      }
      save.disabled = true;
      try {
        if (changed) await this.app.fileManager.processFrontMatter(this.file, properties => writeExpense(properties, previousExpense, total));
        const tasksAdded = await this.appendPlannedTasks();
        new Notice(tasksAdded ? `Daily plan saved with ${tasksAdded} task(s).` : "Daily plan saved.");
        this.close();
        this.onSaved?.();
      } catch (error) {
        console.error(error);
        new Notice(`Could not save the daily plan. ${error instanceof Error ? error.message : String(error)}`);
        save.disabled = false;
      }
    });
  }

  private renderExpenseInput(previous?: number): HTMLInputElement {
    const row = this.contentEl.createDiv({ cls: "obsidian-eve-expense-row" });
    const label = row.createEl("label", { text: "Expense: " });
    const options = { min: "0", step: "0.01" };
    const total = label.createEl("input", { type: "number", value: previous?.toString() ?? "", attr: { ...options, placeholder: "0" } });
    const add = row.createEl("button", { text: "Add", attr: { type: "button" } });
    const adder = row.createDiv({ cls: "obsidian-eve-expense-adder" });
    adder.hidden = true;
    const amount = adder.createEl("input", { type: "number", attr: { ...options, placeholder: "+0", "aria-label": "Expense amount to add" } });
    const confirm = adder.createEl("button", { text: "Add amount", attr: { type: "button" } });
    add.onclick = () => {
      adder.hidden = false;
      add.hidden = true;
      amount.focus();
    };
    const addAmount = () => {
      const extra = readExpense(amount.value);
      const current = readExpense(total.value || "0");
      if (extra === undefined || extra <= 0 || !amount.validity.valid) {
        new Notice("Enter a positive expense amount to add.");
        amount.focus();
        return;
      }
      if (current === undefined || total.validity.badInput || !Number.isFinite(current + extra)) {
        new Notice("Enter a valid expense total first.");
        total.focus();
        return;
      }
      total.value = String(Number((current + extra).toFixed(2)));
      amount.value = "";
      adder.hidden = true;
      add.hidden = false;
      total.focus();
    };
    confirm.onclick = addAmount;
    amount.onkeydown = event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      addAmount();
    };
    return total;
  }

  private renderProgressPlanner(): void {
    const planner = this.contentEl.createDiv({ cls: "obsidian-eve-progress-planner" });
    const items = progressPlanItems(this.app, this.coverField);
    if (!items.length) {
      planner.createEl("p", { text: "No in-progress game, book, anime, or movie notes were found.", cls: "obsidian-eve-muted" });
      return;
    }
    const list = planner.createDiv({ cls: "obsidian-eve-progress-plan-list" });
    for (const type of ["game", "book", "anime"] as const) {
      const groupItems = items.filter((candidate) => candidate.type === type || (type === "anime" && candidate.type === "movie"));
      if (!groupItems.length) continue;
      const group = list.createDiv({ cls: "obsidian-eve-progress-plan-group" });
      for (const item of groupItems) {
        const planningLabel = item.type === "movie" ? `Plan movie ${item.title}` : `Plan next ${item.unit} for ${item.title}`;
        const row = group.createDiv({ cls: "obsidian-eve-progress-plan-row", attr: { role: "checkbox", tabindex: "0", "aria-checked": "false", "aria-label": planningLabel } });
        if (item.coverUrl) row.createEl("img", { cls: "obsidian-eve-progress-plan-cover", attr: { src: item.coverUrl, alt: `Cover for ${item.title}` } });
        else row.createSpan({ cls: "obsidian-eve-progress-plan-cover is-missing", attr: { "aria-label": "Cover unavailable" } });
        if (item.progressText) row.createDiv({ text: item.progressText, cls: "obsidian-eve-progress-plan-progress" });
        const toggle = () => {
          const isSelected = this.plannedProgress.has(item.file.path);
          if (isSelected) this.plannedProgress.delete(item.file.path);
          else this.plannedProgress.set(item.file.path, item);
          row.toggleClass("is-planned", !isSelected);
          row.setAttribute("aria-checked", String(!isSelected));
        };
        row.addEventListener("click", toggle);
        row.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggle();
        });
      }
    }
  }

  private async appendPlannedTasks(): Promise<number> {
    const tasks = [...this.plannedProgress.values()].map(progressTask);
    if (!tasks.length) return 0;
    let added = 0;
    await this.app.vault.process(this.file, (content) => {
      const missing = tasks.filter((task) => !content.includes(task));
      added = missing.length;
      if (!missing.length) return content;
      return appendPlannerTasks(content, getFrontMatterInfo(content).contentStart, missing);
    });
    return added;
  }

  onClose(): void { this.contentEl.empty(); }
}

function createSvg(tag: string, attributes: Record<string, string | number> = {}): SVGElement {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function slicePath(start: number, end: number): string {
  const point = (angle: number) => {
    const radians = angle * Math.PI / 180;
    return [100 + 90 * Math.cos(radians), 100 + 90 * Math.sin(radians)];
  };
  const [x1, y1] = point(start);
  const [x2, y2] = point(end);
  return `M 100 100 L ${x1} ${y1} A 90 90 0 ${end - start > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
}

export function renderActivityChart(
  container: HTMLElement,
  frontmatter: Record<string, unknown>,
  settings: ActivitySettings,
  previous?: Record<string, unknown>
): void {
  const entries = settings.activities.map((activity) => ({ ...activity, minutes: readMinutes(frontmatter[activity.property]) }));
  const total = entries.reduce((sum, entry) => sum + entry.minutes, 0);
  const section = container.createDiv({ cls: "obsidian-eve-activity-chart" });
  section.createEl("h3", { text: "Activities" });
  const body = section.createDiv({ cls: "obsidian-eve-activity-chart-body" });
  const svg = createSvg("svg", { viewBox: "0 0 200 200", role: "img", "aria-label": "Pie chart of activities" });

  if (total === 0) {
    svg.appendChild(createSvg("circle", { cx: 100, cy: 100, r: 90, class: "obsidian-eve-empty-pie" }));
  } else {
    let angle = -90;
    entries.filter((entry) => entry.minutes > 0).forEach((entry) => {
      const next = angle + entry.minutes / total * 360;
      const slice = entries.filter((item) => item.minutes > 0).length === 1
        ? createSvg("circle", { cx: 100, cy: 100, r: 90 })
        : createSvg("path", { d: slicePath(angle, next) });
      slice.setAttribute("fill", validColor(entry.color) ? entry.color : "#808080");
      const title = createSvg("title");
      title.textContent = `${entry.emoji} ${entry.label}: ${entry.minutes} min`;
      slice.appendChild(title);
      svg.appendChild(slice);
      angle = next;
    });
  }
  body.appendChild(svg);

  const legend = body.createDiv({ cls: "obsidian-eve-activity-legend" });
  if (total === 0) legend.createEl("p", { text: "No activity logged yet.", cls: "obsidian-eve-muted" });
  entries.forEach((entry) => {
    const row = legend.createDiv({ cls: "obsidian-eve-activity-legend-row" });
    const swatch = row.createSpan({ cls: "obsidian-eve-activity-swatch" });
    swatch.style.backgroundColor = validColor(entry.color) ? entry.color : "#808080";
    row.createSpan({ text: `${entry.emoji} ${entry.label}` });
    row.createSpan({ text: `${entry.minutes} min · ${total ? Math.round(entry.minutes / total * 100) : 0}%`, cls: "obsidian-eve-muted" });
    if (previous) {
      const difference = entry.minutes - readMinutes(previous[entry.property]);
      row.createSpan({ text: `Yesterday: ${difference > 0 ? "+" : ""}${difference} min`, cls: difference === 0 ? "obsidian-eve-muted" : difference > 0 ? "is-positive" : "is-negative" });
    }
  });
}

export function yesterdayFrontmatter(app: App, current: TFile): Record<string, unknown> | undefined {
  const match = current.basename.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return undefined;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) - 1));
  date.setUTCDate(date.getUTCDate() - 1);
  const name = date.toISOString().slice(0, 10);
  const candidate = app.vault.getAbstractFileByPath(`${current.parent?.path ? `${current.parent.path}/` : ""}${name}.md`);
  return candidate instanceof TFile && isDailyNote(app.metadataCache.getFileCache(candidate)?.frontmatter ?? {})
    ? app.metadataCache.getFileCache(candidate)?.frontmatter
    : undefined;
}
