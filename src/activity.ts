import { App, Modal, Notice, TFile } from "obsidian";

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
  type: "game" | "book" | "anime";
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

function readExpense(value: unknown): string {
  const expense = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(expense) && expense >= 0 ? String(expense) : "";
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

function isOnStatus(frontmatter: Record<string, unknown>): boolean {
  return frontmatterValues(frontmatter.status).some((status) => status === "🟢 On");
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
      if (!isOnStatus(frontmatter)) return [];
      const types = frontmatterValues(frontmatter.type);
      const isAnime = types.includes("📺") || types.some((type) => /^anime$/i.test(type));
      const isBook = types.includes("📚") || types.some((type) => /^book$/i.test(type));
      const isGame = types.includes("🎮") || types.some((type) => /^game$/i.test(type));
      if (!isGame && !isBook && !isAnime) return [];
      const type: ProgressPlanItem["type"] = isGame ? "game" : isBook ? "book" : "anime";
      const emoji = type === "game" ? "🎮" : type === "book" ? "📚" : "📺";
      const unit = isAnime ? "Ep." : isBook || isGame ? "Ch." : "Step";
      const totalValue = isAnime ? frontmatter.episodes : frontmatter.chapters;
      const total = nonNegativeInteger(totalValue);
      const progress = nonNegativeInteger(frontmatter.progress);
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
      const typeOrder = { game: 0, book: 1, anime: 2 };
      return typeOrder[left.type] - typeOrder[right.type] || left.title.localeCompare(right.title);
    });
}

function progressTask(item: ProgressPlanItem): string {
  return `- [ ] ${item.emoji} [[${item.file.basename}]] ${item.unit} ${item.next}`;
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
      .filter((activity) => activity.property !== "📚" && activity.property !== "🎮" && activity.property !== "💻")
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
  private readonly values: Map<string, number>;
  private readonly plannedProgress = new Map<string, ProgressPlanItem>();

  constructor(
    app: App,
    private readonly file: TFile,
    private readonly frontmatter: Record<string, unknown>,
    private readonly settings: ActivitySettings,
    private readonly coverField: string
  ) {
    super(app);
    this.values = new Map(settings.activities.map((activity) => [activity.property, readMinutes(this.frontmatter[activity.property]) ]));
  }

  onOpen(): void {
    this.modalEl.addClass("obsidian-eve-activity-modal");
    this.contentEl.createEl("h2", { text: this.file.basename, cls: "obsidian-eve-daily-log-date" });
    const details = this.contentEl.createDiv({ cls: "obsidian-eve-daily-details" });
    const expenseRow = details.createDiv({ cls: "obsidian-eve-activity-row" });
    expenseRow.createEl("label", { text: "🛒", attr: { for: "obsidian-eve-expense-total" } });
    const expenseControls = expenseRow.createDiv({ cls: "obsidian-eve-activity-controls" });
    const expenseTotal = expenseControls.createEl("input", {
      type: "number",
      attr: { id: "obsidian-eve-expense-total", min: "0", step: "0.01", placeholder: "0", "aria-label": "Expense total" }
    });
    expenseTotal.value = readExpense(this.frontmatter["🛒"]);
    const addExpense = expenseControls.createEl("button", { text: "Add", attr: { type: "button" } });
    const amountToAdd = expenseControls.createEl("input", {
      type: "number",
      attr: { min: "0", step: "0.01", placeholder: "+0", "aria-label": "Expense amount to add" }
    });
    const confirmExpense = expenseControls.createEl("button", { text: "✓", attr: { type: "button", "aria-label": "Add entered expense" } });
    const hideExpenseAdder = () => {
      amountToAdd.style.display = "none";
      confirmExpense.style.display = "none";
      addExpense.style.display = "";
    };
    hideExpenseAdder();
    addExpense.addEventListener("click", () => {
      addExpense.style.display = "none";
      amountToAdd.style.display = "";
      confirmExpense.style.display = "";
      amountToAdd.value = "";
      amountToAdd.focus();
    });
    confirmExpense.addEventListener("click", () => {
      const amount = Number(amountToAdd.value);
      if (!Number.isFinite(amount) || amount <= 0) {
        amountToAdd.focus();
        new Notice("Enter a positive expense amount to add.");
        return;
      }
      const current = Number(expenseTotal.value) || 0;
      expenseTotal.value = String(current + amount);
      hideExpenseAdder();
    });
    this.renderProgressPlanner();

    const inputs = new Map<string, HTMLInputElement>();

    this.settings.activities.forEach((activity, index) => {
      const row = this.contentEl.createDiv({ cls: "obsidian-eve-activity-row" });
      row.createEl("label", { text: activity.emoji, attr: { for: `obsidian-eve-activity-${index}`, "aria-label": activity.label } });
      const controls = row.createDiv({ cls: "obsidian-eve-activity-controls" });
      const decrement = controls.createEl("button", { text: `−${this.settings.stepMinutes}m`, attr: { type: "button" } });
      const input = controls.createEl("input", { type: "number", attr: { id: `obsidian-eve-activity-${index}`, min: "0", step: "1" } });
      input.value = String(this.values.get(activity.property) ?? 0);
      const increment = controls.createEl("button", { text: `+${this.settings.stepMinutes}m`, attr: { type: "button" } });
      const adjust = (delta: number) => {
        const value = Number(input.value);
        input.value = String(Math.max(0, (Number.isSafeInteger(value) ? value : 0) + delta));
      };
      decrement.addEventListener("click", () => adjust(-this.settings.stepMinutes));
      increment.addEventListener("click", () => adjust(this.settings.stepMinutes));
      inputs.set(activity.property, input);
    });

    const actions = this.contentEl.createDiv({ cls: "obsidian-eve-activity-actions" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta" });
    save.addEventListener("click", async () => {
      const totalExpense = expenseTotal.value.trim() ? Number(expenseTotal.value) : 0;
      if (!Number.isFinite(totalExpense) || totalExpense < 0) {
        expenseTotal.focus();
        new Notice("Enter a non-negative expense total.");
        return;
      }
      const values = new Map<string, number>();
      for (const [property, input] of inputs) {
        const value = input.value.trim() ? Number(input.value) : 0;
        if (!Number.isSafeInteger(value) || value < 0) {
          input.focus();
          new Notice("Enter a non-negative whole number of minutes for each activity.");
          return;
        }
        values.set(property, value);
      }
      save.disabled = true;
      try {
        await this.app.fileManager.processFrontMatter(this.file, (frontmatter) => {
          frontmatter["🛒"] = totalExpense;
          for (const [property, value] of values) frontmatter[property] = value;
        });
        const tasksAdded = await this.appendPlannedTasks();
        new Notice(tasksAdded ? `Daily plan saved with ${tasksAdded} task(s).` : "Daily plan saved.");
        this.close();
      } catch (error) {
        console.error(error);
        new Notice("Could not save activity time.");
        save.disabled = false;
      }
    });
  }

  private renderProgressPlanner(): void {
    const planner = this.contentEl.createDiv({ cls: "obsidian-eve-progress-planner" });
    const items = progressPlanItems(this.app, this.coverField);
    if (!items.length) {
      planner.createEl("p", { text: "No notes with status 🟢 On were found.", cls: "obsidian-eve-muted" });
      return;
    }
    const list = planner.createDiv({ cls: "obsidian-eve-progress-plan-list" });
    for (const type of ["game", "book", "anime"] as const) {
      const groupItems = items.filter((candidate) => candidate.type === type);
      if (!groupItems.length) continue;
      const group = list.createDiv({ cls: "obsidian-eve-progress-plan-group" });
      for (const item of groupItems) {
        const row = group.createDiv({ cls: "obsidian-eve-progress-plan-row", attr: { role: "checkbox", tabindex: "0", "aria-checked": "false", "aria-label": `Plan next ${item.unit} for ${item.title}` } });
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
      const taskHeading = /^##\s+📋\s+Tasks\s*$(?:\r?\n)?/im.exec(content);
      if (!taskHeading || taskHeading.index === undefined) {
        return `${content.replace(/\s*$/, "")}${content.trim() ? "\n\n" : ""}## 📋 Tasks\n\n${missing.join("\n")}\n`;
      }
      const sectionStart = taskHeading.index + taskHeading[0].length;
      const nextHeading = /^##\s+/m.exec(content.slice(sectionStart));
      if (!nextHeading || nextHeading.index === undefined) {
        return `${content.replace(/\s*$/, "")}\n\n${missing.join("\n")}\n`;
      }
      const insertionPoint = sectionStart + nextHeading.index;
      const before = content.slice(0, insertionPoint).replace(/\s*$/, "");
      const after = content.slice(insertionPoint).replace(/^\s*/, "");
      return `${before}\n\n${missing.join("\n")}\n\n${after}`;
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
