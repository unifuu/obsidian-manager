import { addIcon, App, Modal, Notice, Plugin, setIcon, TFile } from "obsidian";

const PROGRESS_ICON_ID = "obsidian-eve-progress-checklist";
const PROGRESS_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 1.5 1.5L7 5"/><path d="M10 6h11"/><path d="m3 12 1.5 1.5L7 11"/><path d="M10 12h11"/><path d="m3 18 1.5 1.5L7 17"/><path d="M10 18h11"/></svg>';

type Frontmatter = Record<string, unknown>;

type ChecklistItem = {
  done: boolean;
  number: number;
  title: string;
  lineIndex: number;
};

type ProgressData = { items: ChecklistItem[]; total: number };

function noteTypes(frontmatter: Frontmatter): string[] {
  const rawTypes = frontmatter.type;
  const types = Array.isArray(rawTypes) ? rawTypes : [rawTypes];
  return types.flatMap((rawType) => {
    if (rawType === null || rawType === undefined) return [];
    return [String(rawType).replace(/^\[\[/, "").replace(/\]\]$/, "").split("|", 1)[0].trim()];
  });
}

function isGameNote(frontmatter: Frontmatter): boolean {
  return noteTypes(frontmatter).some((type) => type === "🎮" || /^game$/i.test(type));
}

function isBookNote(frontmatter: Frontmatter): boolean {
  return noteTypes(frontmatter).some((type) => type === "📚" || /^book$/i.test(type));
}

function frontmatterText(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return "";
  const match = first.trim().match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
  return match ? (match[2] || match[1]).trim() : first.trim();
}

function parseChecklist(content: string, section: "Chapters"): ChecklistItem[] {
  const lines = content.split(/\r?\n/);
  const heading = new RegExp(`^##\\s+${section}\\s*$`, "i");
  const headingIndex = lines.findIndex((line) => heading.test(line));
  if (headingIndex < 0) return [];
  const endIndex = lines.findIndex((line, index) => index > headingIndex && /^#{1,2}\s/.test(line));
  const items: ChecklistItem[] = [];
  for (let index = headingIndex + 1; index < (endIndex < 0 ? lines.length : endIndex); index++) {
    const match = lines[index].match(/^\s*[-*+]\s+\[([ xX])\]\s+(\d+)\s*(?:[.)]|:|-)\s*(.*?)\s*$/);
    if (match?.[3]) items.push({ done: match[1].toLowerCase() === "x", number: Number(match[2]), title: match[3], lineIndex: index });
  }
  return items;
}

function initialProgress(items: ChecklistItem[], rawProgress: unknown, total: number): number {
  const checked = items.filter((item) => item.done).length;
  const stored = Number(rawProgress);
  const value = checked > 0 ? checked : Number.isFinite(stored) && stored >= 0 ? Math.round(stored) : 0;
  return Math.max(0, Math.min(total, value));
}

function updateChecklist(content: string, progress: number, section: "Chapters"): string {
  const items = parseChecklist(content, section);
  if (!items.length) return content;
  const lines = content.split(/\r?\n/);
  const completed = Math.max(0, Math.min(items.length, Math.round(progress)));
  items.forEach((item, index) => {
    lines[item.lineIndex] = lines[item.lineIndex].replace(/\[([ xX])\]/, index < completed ? "[x]" : "[ ]");
  });
  return lines.join(content.includes("\r\n") ? "\r\n" : "\n");
}

function today(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

class ProgressModal extends Modal {
  private progress: number;

  constructor(
    app: App,
    private title: string,
    private cover: string,
    private items: ChecklistItem[],
    initial: number,
    private total: number,
    private onSaveProgress: (progress: number, data: ProgressData) => Promise<void>,
    private onSuspend: () => Promise<void>
  ) {
    super(app);
    this.progress = initial;
  }

  onOpen(): void {
    this.modalEl.addClass("obsidian-eve-progress-modal");
    this.contentEl.addClass("obsidian-eve-progress-content");
    const tools = this.contentEl.createDiv({ cls: "obsidian-eve-progress-tools" });
    const suspend = tools.createEl("button", {
      cls: "obsidian-eve-progress-refresh",
      attr: { type: "button", "aria-label": "Suspend progress", title: "Suspend progress" }
    });
    setIcon(suspend, "pause");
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

    const render = () => {
      const percent = this.total ? Math.round((this.progress / this.total) * 100) : 0;
      input.value = String(this.progress);
      fill.style.width = `${percent}%`;
      percentage.setText(`${percent}%`);
      const item = this.progress > 0 ? this.items[this.progress - 1] : undefined;
      current.setText(item
        ? `${this.progress}. ${item.title}`
        : `Chapter ${this.progress} of ${this.total}`);
    };
    const setProgress = (value: string | number) => {
      this.progress = Math.max(0, Math.min(this.total, Math.round(Number(value) || 0)));
      render();
    };
    decrement.addEventListener("click", () => setProgress(this.progress - 1));
    increment.addEventListener("click", () => setProgress(this.progress + 1));
    input.addEventListener("change", () => setProgress(input.value));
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

  onClose(): void { this.contentEl.empty(); }
}

export class ProgressTracker {
  constructor(private app: App) {}

  register(plugin: Plugin): void {
    addIcon(PROGRESS_ICON_ID, PROGRESS_ICON_SVG);
    plugin.addCommand({
      id: "update-active-note-progress",
      icon: PROGRESS_ICON_ID,
      name: "Update progress for active game or book note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
        if (!(file instanceof TFile) || (!isGameNote(frontmatter) && !isBookNote(frontmatter))) return false;
        if (!checking) void this.open(file, frontmatter);
        return true;
      }
    });
  }

  openActiveNote(): boolean {
    const file = this.app.workspace.getActiveFile();
    const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
    if (!(file instanceof TFile) || (!isGameNote(frontmatter) && !isBookNote(frontmatter))) {
      return false;
    }
    void this.open(file, frontmatter);
    return true;
  }

  private async open(file: TFile, frontmatter: Frontmatter): Promise<void> {
    try {
      const title = frontmatterText(frontmatter.title) || file.basename;
      const content = await this.app.vault.read(file);
      const section = "Chapters";
      const items = parseChecklist(content, section);
      const totalProperty = frontmatter.chapters;
      const configuredTotal = Number(Array.isArray(totalProperty) ? totalProperty[0] : totalProperty);
      const propertyTotal = Number.isFinite(configuredTotal) && configuredTotal > 0 ? Math.floor(configuredTotal) : 0;
      const checklistTotal = Math.max(0, ...items.map((item) => item.number));
      const total = isBookNote(frontmatter) ? Math.max(propertyTotal, checklistTotal) : items.length;
      const cover = frontmatterText(frontmatter.cover);
      new ProgressModal(
        this.app,
        title,
        cover,
        items,
        initialProgress(items, frontmatter.progress, total),
        total,
        async (progress, data) => {
          if (data.items.length) {
            const latestContent = await this.app.vault.read(file);
            if (parseChecklist(latestContent, section).length !== data.items.length) {
              throw new Error(`The ${section.toLowerCase()} checklist changed while the progress window was open. Reopen it and try again.`);
            }
            const updatedContent = updateChecklist(latestContent, progress, section);
            if (updatedContent !== latestContent) await this.app.vault.modify(file, updatedContent);
          }
          await this.app.fileManager.processFrontMatter(file, (properties) => {
            properties.chapters = data.total;
            properties.progress = progress;
            properties.status = data.total > 0 ? progress >= data.total : false;
            if (data.total > 0 && progress >= data.total) {
              properties.finished = today();
            }
          });
          new Notice(`Progress saved: ${progress}/${data.total}`);
        },
        async () => {
          await this.app.fileManager.processFrontMatter(file, (properties) => {
            properties.status = null;
          });
          new Notice("Progress suspended.");
        }
      ).open();
    } catch (error) {
      console.error(error);
      new Notice(`Could not open progress: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
