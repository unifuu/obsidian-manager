import {
  App,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  normalizePath
} from "obsidian";
import {
  ActivityModal,
  ActivitySettings,
  DEFAULT_ACTIVITY_SETTINGS,
  isDailyNote,
  normalizeActivitySettings,
  renderActivityChart,
  yesterdayFrontmatter
} from "./activity";
import {
  DEFAULT_METADATA_SETTINGS,
  MetadataFiller,
  MetadataSettings,
  normalizeMetadataSettings
} from "./metadata";
import { ProgressTracker } from "./progress";
import { registerDailyTaskFormatting } from "./daily-tasks";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
const SHOW_DELAY_MS = 250;
const HIDE_DELAY_MS = 120;

interface FolderMapping {
  noteFolder: string;
  targetFolder: string;
}

interface RelationMapping {
  property: string;
  targetFolder: string;
}

interface OrganizerRuleDefaults {
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
}

interface ObsidianEveSettings extends ActivitySettings, MetadataSettings {
  coverField: string;
  imagesSourceFolder: string;
  folderMappings: FolderMapping[];
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
}

const DEFAULT_SETTINGS: ObsidianEveSettings = {
  coverField: "cover",
  imagesSourceFolder: "",
  folderMappings: [],
  noteRelationMappings: [
  ],
  questionNoteTargetFolder: "",
  ...DEFAULT_ACTIVITY_SETTINGS,
  ...DEFAULT_METADATA_SETTINGS
};

function isImageFile(file: TFile | null): file is TFile {
  return file !== null && IMAGE_EXTENSIONS.has(file.extension.toLowerCase());
}

function extractLinkPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let path = value.trim().replace(/^!/, "");
  const wikiLink = path.match(/^\[\[(.+?)\]\]$/);
  if (wikiLink) path = wikiLink[1];
  if (path.includes("|")) path = path.split("|", 1)[0];
  const markdownLink = path.match(/^!?\[.*?\]\((.+?)\)$/);
  if (markdownLink) path = markdownLink[1];
  return path.trim() || null;
}

export default class ObsidianEvePlugin extends Plugin {
  settings: ObsidianEveSettings = DEFAULT_SETTINGS;
  private preview: HTMLDivElement | null = null;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private activeLink: HTMLElement | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.installHoverPreview();
    registerDailyTaskFormatting(this, this.app);

    this.addRibbonIcon("folder-cog", "Organize vault files", () => void this.organizeFiles());
    this.addCommand({
      id: "organize-vault-files",
      name: "Organize vault files",
      callback: () => void this.organizeFiles()
    });
    this.addRibbonIcon("pie-chart", "Log activity time", () => this.openActivityForActiveNote());
    this.addCommand({
      id: "log-activity-time",
      name: "Log activity time for active daily note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
        if (!(file instanceof TFile) || !isDailyNote(frontmatter)) return false;
        if (!checking) this.openActivityModal(file, frontmatter);
        return true;
      }
    });
    this.addCommand({
      id: "fill-metadata",
      name: "Fill metadata based on note type",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!(file instanceof TFile) || file.extension !== "md") return false;
        if (!checking) void new MetadataFiller(this.app, () => this.settings, () => this.saveSettings()).fill(file);
        return true;
      }
    });
    new ProgressTracker(this.app).register(this);
    this.registerMarkdownCodeBlockProcessor("activity-tracker", (_source, element, context) => {
      const file = this.app.vault.getAbstractFileByPath(context.sourcePath);
      if (!(file instanceof TFile)) {
        element.createEl("p", { text: "Could not find the note for this activity chart." });
        return;
      }
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
      renderActivityChart(element, frontmatter, this.settings, yesterdayFrontmatter(this.app, file));
    });
    this.addSettingTab(new ObsidianEveSettingTab(this.app, this));
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData() as Partial<ObsidianEveSettings> | null;
    const legacy = saved ? null : await this.loadLegacyOrganizerSettings();
    const organizerDefaults = await this.loadOrganizerRuleDefaults();
    const activityLegacy = await this.loadLegacyActivitySettings();
    const metadataLegacy = await this.loadLegacyMetadataSettings();
    const source = { ...(legacy ?? {}), ...(saved ?? {}) };
    const activity = normalizeActivitySettings(source.activities ? source : activityLegacy);
    const hasMetadataSettings = Object.prototype.hasOwnProperty.call(source, "twitchClientId");
    const metadata = normalizeMetadataSettings(hasMetadataSettings ? source : metadataLegacy);
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...organizerDefaults,
      ...source,
      folderMappings: Array.isArray(source.folderMappings) ? source.folderMappings : DEFAULT_SETTINGS.folderMappings,
      noteRelationMappings: this.normalizeRelationMappings(
        Array.isArray(source.noteRelationMappings) ? source.noteRelationMappings : organizerDefaults.noteRelationMappings
      ),
      questionNoteTargetFolder: typeof source.questionNoteTargetFolder === "string"
        ? source.questionNoteTargetFolder
        : organizerDefaults.questionNoteTargetFolder,
      ...activity,
      ...metadata
    };
    const needsActivityMigration = !Array.isArray(saved?.activities) && activityLegacy !== null;
    const needsActivityRemoval = Array.isArray(source.activities)
      && source.activities.some((activity) => activity?.property === "📚");
    const needsMetadataMigration = !hasMetadataSettings && metadataLegacy !== null;
    if ((!saved && legacy) || needsActivityMigration || needsActivityRemoval || needsMetadataMigration) await this.saveSettings();
  }

  private async loadLegacyOrganizerSettings(): Promise<Partial<ObsidianEveSettings> | null> {
    const path = normalizePath(`${this.app.vault.configDir}/plugins/obsidian-organizer/data.json`);
    try {
      return JSON.parse(await this.app.vault.adapter.read(path)) as Partial<ObsidianEveSettings>;
    } catch {
      return null;
    }
  }

  private async loadOrganizerRuleDefaults(): Promise<OrganizerRuleDefaults> {
    const fallback: OrganizerRuleDefaults = {
      noteRelationMappings: [...DEFAULT_SETTINGS.noteRelationMappings],
      questionNoteTargetFolder: DEFAULT_SETTINGS.questionNoteTargetFolder
    };
    if (!this.manifest.dir) return fallback;
    try {
      const path = normalizePath(`${this.manifest.dir}/organizer-rules.json`);
      const parsed = JSON.parse(await this.app.vault.adapter.read(path)) as Partial<OrganizerRuleDefaults>;
      return {
        noteRelationMappings: Array.isArray(parsed.noteRelationMappings)
          ? parsed.noteRelationMappings.filter((mapping): mapping is RelationMapping =>
            typeof mapping?.property === "string" && typeof mapping?.targetFolder === "string")
          : fallback.noteRelationMappings,
        questionNoteTargetFolder: typeof parsed.questionNoteTargetFolder === "string"
          ? parsed.questionNoteTargetFolder
          : fallback.questionNoteTargetFolder
      };
    } catch {
      return fallback;
    }
  }

  private async loadLegacyActivitySettings(): Promise<Partial<ActivitySettings> | null> {
    const path = normalizePath(`${this.app.vault.configDir}/plugins/obsidian-activity-tracker/data.json`);
    try {
      return JSON.parse(await this.app.vault.adapter.read(path)) as Partial<ActivitySettings>;
    } catch {
      return null;
    }
  }

  private async loadLegacyMetadataSettings(): Promise<Partial<MetadataSettings> | null> {
    const path = normalizePath(`${this.app.vault.configDir}/plugins/obsidian-metadata-filler/data.json`);
    try {
      return JSON.parse(await this.app.vault.adapter.read(path)) as Partial<MetadataSettings>;
    } catch {
      return null;
    }
  }

  private normalizeRelationMappings(mappings: unknown): RelationMapping[] {
    return Array.isArray(mappings)
      ? mappings.filter((mapping): mapping is RelationMapping =>
        typeof mapping?.property === "string"
        && mapping.property.trim().toLowerCase() !== "author"
        && typeof mapping?.targetFolder === "string")
      : [...DEFAULT_SETTINGS.noteRelationMappings];
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  openActivityForActiveNote(): void {
    const file = this.app.workspace.getActiveFile();
    const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
    if (!(file instanceof TFile) || !isDailyNote(frontmatter)) {
      new Notice("Open a daily note marked with type: [[🗓️]] to log activity time.");
      return;
    }
    this.openActivityModal(file, frontmatter);
  }

  private openActivityModal(file: TFile, frontmatter: Record<string, unknown>): void {
    new ActivityModal(this.app, file, frontmatter, this.settings).open();
  }

  private installHoverPreview(): void {
    this.preview = document.body.createDiv({ cls: "obsidian-eve-hover-preview" });
    this.preview.setAttribute("role", "tooltip");
    this.preview.style.display = "none";

    // Navigation can replace the hovered editor element before its pointer-out
    // event is delivered, so dismiss the preview at both navigation boundaries.
    this.registerEvent(this.app.workspace.on("file-open", () => this.hidePreview()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.hidePreview()));

    this.registerDomEvent(document, "pointerover", (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLElement>("a.internal-link, .cm-hmd-internal-link");
      if (!link || link === this.activeLink) return;
      this.clearHideTimer();
      this.activeLink = link;
      this.schedulePreview(link);
    });

    this.registerDomEvent(document, "pointerout", (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLElement>("a.internal-link, .cm-hmd-internal-link");
      if (!link || link !== this.activeLink) return;
      this.scheduleHide();
    });

    this.registerDomEvent(document, "pointerdown", () => this.hidePreview());
    this.registerDomEvent(document, "click", (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("a.internal-link, .cm-hmd-internal-link")) {
        this.hidePreview();
      }
    }, { capture: true });
    this.register(() => this.preview?.remove());
  }

  private schedulePreview(link: HTMLElement): void {
    this.clearShowTimer();
    this.showTimer = window.setTimeout(() => {
      if (this.activeLink !== link || !this.preview || !link.isConnected) return this.hidePreview();
      const target = link.getAttribute("data-href") ?? link.textContent?.trim();
      const note = target ? this.resolveNote(target) : null;
      const cover = note ? this.coverUrl(note) : null;
      if (!note || !cover) return this.hidePreview();
      const noteName = note.basename;

      this.preview.empty();
      const image = this.preview.createEl("img", { attr: { src: cover, alt: `Cover for ${noteName}` } });
      image.addEventListener("error", () => this.hidePreview(), { once: true });
      image.addEventListener("load", () => {
        if (this.activeLink !== link || !this.preview || !link.isConnected) return this.hidePreview();
        this.positionPreview(link);
        this.preview.style.display = "block";
      }, { once: true });
      this.preview.style.display = "none";
    }, SHOW_DELAY_MS);
  }

  private resolveNote(linkPath: string, sourcePath = ""): TFile | null {
    const activePath = sourcePath || this.app.workspace.getActiveViewOfType(MarkdownView)?.file?.path || "";
    const file = this.app.metadataCache.getFirstLinkpathDest(linkPath, activePath)
      ?? this.app.metadataCache.getFirstLinkpathDest(linkPath, "");
    return file instanceof TFile && file.extension === "md" ? file : null;
  }

  private coverUrl(note: TFile): string | null {
    const rawCover = this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.settings.coverField];
    const coverPath = extractLinkPath(rawCover);
    if (!coverPath) return null;
    if (/^(https?:|data:)/i.test(coverPath)) return coverPath;
    const file = this.app.metadataCache.getFirstLinkpathDest(coverPath, note.path);
    return file instanceof TFile ? this.app.vault.getResourcePath(file) : null;
  }

  private positionPreview(link: HTMLElement): void {
    if (!this.preview || !link.isConnected) return void this.hidePreview();
    const rect = link.getBoundingClientRect();
    const width = 220;
    const gap = 12;
    const left = rect.right + gap + width <= window.innerWidth - 8
      ? rect.right + gap
      : Math.max(8, rect.left - width - gap);
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - 328));
    this.preview.setCssProps({ left: `${left}px`, top: `${top}px` });
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    this.hideTimer = window.setTimeout(() => this.hidePreview(), HIDE_DELAY_MS);
  }

  private hidePreview(): void {
    this.clearShowTimer();
    this.clearHideTimer();
    this.activeLink = null;
    if (this.preview) this.preview.style.display = "none";
  }

  private clearShowTimer(): void {
    if (this.showTimer !== null) window.clearTimeout(this.showTimer);
    this.showTimer = null;
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }

  async organizeFiles(): Promise<void> {
    const markdownFiles = this.app.vault.getMarkdownFiles();
    const moves: string[] = [];
    const errors: string[] = [];
    await this.organizeQuestionRootNotes(markdownFiles, moves, errors);
    await this.organizeReferencedRootNotes(markdownFiles, moves, errors);
    await this.organizeCoverImages(markdownFiles, moves, errors);

    const detail = moves.length ? `\n${moves.map((move) => `• ${move}`).join("\n")}` : "";
    new Notice(`Obsidian Manager moved ${moves.length} file(s).${detail}`, 8000);
    if (errors.length) console.error("Obsidian Manager organization errors:", errors);
  }

  private async organizeQuestionRootNotes(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    const targetFolder = this.settings.questionNoteTargetFolder.replace(/\/$/, "");
    if (!targetFolder) return;
    for (const file of files.filter((item) => !item.path.includes("/") && item.basename.endsWith("?"))) {
      await this.moveFile(file, targetFolder, moves, errors);
    }
  }

  private async organizeReferencedRootNotes(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    for (const mapping of this.settings.noteRelationMappings) {
      const property = mapping.property.trim();
      const targetFolder = mapping.targetFolder.replace(/\/$/, "");
      if (!property || !targetFolder) continue;

      for (const rootNote of files.filter((file) => !file.path.includes("/"))) {
        const referenced = files.some((source) => {
          const value = this.app.metadataCache.getFileCache(source)?.frontmatter?.[property];
          return (Array.isArray(value) ? value : [value]).some((item) => {
            const path = extractLinkPath(item);
            return path !== null && this.resolveNote(path, source.path)?.path === rootNote.path;
          });
        });
        if (referenced) await this.moveFile(rootNote, targetFolder, moves, errors);
      }
    }
  }

  private async organizeCoverImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    const sourceFolder = this.settings.imagesSourceFolder.replace(/\/$/, "");
    for (const note of files) {
      const mapping = this.settings.folderMappings.find((item) =>
        !item.noteFolder || note.path.startsWith(`${item.noteFolder.replace(/\/$/, "")}/`));
      if (!mapping?.targetFolder) continue;
      const coverPath = extractLinkPath(this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.settings.coverField]);
      if (!coverPath || /^(https?:|data:)/i.test(coverPath)) continue;
      const cover = this.app.metadataCache.getFirstLinkpathDest(coverPath, note.path);
      if (!(cover instanceof TFile) || !isImageFile(cover)) continue;
      if ((cover.parent?.path ?? "") !== sourceFolder) continue;
      await this.moveFile(cover, mapping.targetFolder, moves, errors);
    }
  }

  private async moveFile(file: TFile, targetFolder: string, moves: string[], errors: string[]): Promise<void> {
    try {
      await this.ensureFolder(targetFolder);
      const targetPath = this.nonCollidingPath(targetFolder, file.name);
      if (targetPath === file.path) return;
      await this.app.fileManager.renameFile(file, targetPath);
      moves.push(`${file.name} → ${targetPath}`);
    } catch (error) {
      errors.push(`${file.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async ensureFolder(path: string): Promise<void> {
    let current = "";
    for (const part of normalizePath(path).split("/").filter(Boolean)) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) await this.app.vault.createFolder(current).catch(() => undefined);
    }
  }

  private nonCollidingPath(folder: string, name: string): string {
    const extensionIndex = name.lastIndexOf(".");
    const base = extensionIndex === -1 ? name : name.slice(0, extensionIndex);
    const extension = extensionIndex === -1 ? "" : name.slice(extensionIndex);
    let candidate = normalizePath(`${folder}/${name}`);
    for (let index = 1; this.app.vault.getAbstractFileByPath(candidate); index++) {
      candidate = normalizePath(`${folder}/${base}-${index}${extension}`);
    }
    return candidate;
  }
}

class ObsidianEveSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ObsidianEvePlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Obsidian Manager settings" });
    containerEl.createEl("p", { text: "Manage cover-image and related root-note routing. Character formatting is intentionally not included." });

    new Setting(containerEl)
      .setName("Cover property")
      .setDesc("The frontmatter property that contains a note cover.")
      .addText((text) => text.setValue(this.plugin.settings.coverField).onChange(async (value) => {
        this.plugin.settings.coverField = value.trim() || "cover";
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName("Image source folder")
      .setDesc("Only cover images in this folder are moved; leave blank for the vault root.")
      .addText((text) => text.setValue(this.plugin.settings.imagesSourceFolder).onChange(async (value) => {
        this.plugin.settings.imagesSourceFolder = value.trim();
        await this.plugin.saveSettings();
      }));

    this.renderFolderMappings(containerEl);
    this.renderRelationMappings(containerEl);
    this.renderActivitySettings(containerEl);
    this.renderMetadataSettings(containerEl);
  }

  private renderFolderMappings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Cover image rules" });
    for (const [index, mapping] of this.plugin.settings.folderMappings.entries()) {
      new Setting(containerEl)
        .addText((text) => text.setPlaceholder("Note folder").setValue(mapping.noteFolder).onChange(async (value) => {
          mapping.noteFolder = value.trim(); await this.plugin.saveSettings();
        }))
        .addText((text) => text.setPlaceholder("Image target folder").setValue(mapping.targetFolder).onChange(async (value) => {
          mapping.targetFolder = value.trim(); await this.plugin.saveSettings();
        }))
        .addExtraButton((button) => button.setIcon("trash").setTooltip("Delete rule").onClick(async () => {
          this.plugin.settings.folderMappings.splice(index, 1); await this.plugin.saveSettings(); this.display();
        }));
    }
    new Setting(containerEl).addButton((button) => button.setButtonText("Add cover rule").onClick(async () => {
      this.plugin.settings.folderMappings.push({ noteFolder: "", targetFolder: "" }); await this.plugin.saveSettings(); this.display();
    }));
  }

  private renderRelationMappings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Related root-note rules" });
    containerEl.createEl("p", { text: "Moves root-level notes when another note links to them through the specified property." });
    for (const [index, mapping] of this.plugin.settings.noteRelationMappings.entries()) {
      new Setting(containerEl)
        .addText((text) => text.setPlaceholder("Property, e.g. studio").setValue(mapping.property).onChange(async (value) => {
          mapping.property = value.trim(); await this.plugin.saveSettings();
        }))
        .addText((text) => text.setPlaceholder("Target folder").setValue(mapping.targetFolder).onChange(async (value) => {
          mapping.targetFolder = value.trim(); await this.plugin.saveSettings();
        }))
        .addExtraButton((button) => button.setIcon("trash").setTooltip("Delete rule").onClick(async () => {
          this.plugin.settings.noteRelationMappings.splice(index, 1); await this.plugin.saveSettings(); this.display();
        }));
    }
    new Setting(containerEl).addButton((button) => button.setButtonText("Add related-note rule").onClick(async () => {
      this.plugin.settings.noteRelationMappings.push({ property: "", targetFolder: "" }); await this.plugin.saveSettings(); this.display();
    }));

    new Setting(containerEl)
      .setName("Question-note target folder")
      .setDesc("Moves root-level Markdown notes whose filename ends with ? to this folder.")
      .addText((text) => text.setPlaceholder("Questions").setValue(this.plugin.settings.questionNoteTargetFolder).onChange(async (value) => {
        this.plugin.settings.questionNoteTargetFolder = value.trim(); await this.plugin.saveSettings();
      }));
  }

  private renderActivitySettings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Daily activity tracking" });
    containerEl.createEl("p", { text: "Log time on daily notes and render an activity-tracker chart in Reading view." });

    new Setting(containerEl)
      .setName("Quick adjustment")
      .setDesc("Minutes added or removed by the activity modal buttons.")
      .addText((text) => text
        .setValue(String(this.plugin.settings.stepMinutes))
        .setPlaceholder("15")
        .onChange(async (value) => {
          const minutes = Number(value);
          if (Number.isSafeInteger(minutes) && minutes > 0) {
            this.plugin.settings.stepMinutes = minutes;
            await this.plugin.saveSettings();
          }
        }));

    for (const [index, activity] of this.plugin.settings.activities.entries()) {
      containerEl.createEl("h4", { text: `Activity ${index + 1}` });
      new Setting(containerEl)
        .setName("Emoji")
        .setDesc("Shown in the activity modal and chart legend.")
        .addText((text) => text.setValue(activity.emoji).setPlaceholder("✨").onChange(async (value) => {
          activity.emoji = value.trim();
          await this.plugin.saveSettings();
        }));
      new Setting(containerEl)
        .setName("Name")
        .setDesc("A label such as Gaming or Developing.")
        .addText((text) => text.setValue(activity.label).setPlaceholder("Gaming").onChange(async (value) => {
          if (value.trim()) {
            activity.label = value.trim();
            await this.plugin.saveSettings();
          }
        }));
      new Setting(containerEl)
        .setName("Frontmatter property")
        .setDesc("The property written to each daily note.")
        .addText((text) => text.setValue(activity.property).setPlaceholder("✨").onChange(async (value) => {
          const property = value.trim();
          const duplicate = this.plugin.settings.activities.some((item, itemIndex) => itemIndex !== index && item.property === property);
          if (property && property !== "type" && !duplicate) {
            activity.property = property;
            await this.plugin.saveSettings();
          }
        }));
      new Setting(containerEl)
        .setName("Chart color")
        .setDesc("Any valid CSS color, for example #22c55e.")
        .addText((text) => text.setValue(activity.color).setPlaceholder("#22c55e").onChange(async (value) => {
          if (CSS.supports("color", value)) {
            activity.color = value;
            await this.plugin.saveSettings();
          }
        }));
      new Setting(containerEl)
        .setName("Remove this activity")
        .setDesc("This does not remove activity values already stored in notes.")
        .addButton((button) => button.setButtonText("Remove").setWarning().onClick(async () => {
          this.plugin.settings.activities.splice(index, 1);
          await this.plugin.saveSettings();
          this.display();
        }));
    }

    new Setting(containerEl)
      .addButton((button) => button.setButtonText("Add activity").setCta().onClick(async () => {
        const index = this.plugin.settings.activities.length + 1;
        this.plugin.settings.activities.push({ property: `activity_${index}`, emoji: "✨", label: `Activity ${index}`, color: "#3b82f6" });
        await this.plugin.saveSettings();
        this.display();
      }))
      .addButton((button) => button.setButtonText("Restore defaults").onClick(async () => {
        this.plugin.settings.activities = DEFAULT_ACTIVITY_SETTINGS.activities.map((activity) => ({ ...activity }));
        this.plugin.settings.stepMinutes = DEFAULT_ACTIVITY_SETTINGS.stepMinutes;
        await this.plugin.saveSettings();
        this.display();
      }));
  }

  private renderMetadataSettings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Metadata filling" });
    containerEl.createEl("p", { text: "IGDB credentials are stored only in this vault's local data.json and are never included in the plugin source." });
    new Setting(containerEl)
      .setName("IGDB Client ID")
      .addText((text) => text.setValue(this.plugin.settings.twitchClientId).onChange(async (value) => {
        this.plugin.settings.twitchClientId = value.trim();
        this.plugin.settings.accessToken = "";
        this.plugin.settings.tokenExpiresAt = 0;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName("IGDB Client Secret")
      .addText((text) => {
        text.inputEl.type = "password";
        text.setValue(this.plugin.settings.twitchClientSecret).onChange(async (value) => {
          this.plugin.settings.twitchClientSecret = value.trim();
          this.plugin.settings.accessToken = "";
          this.plugin.settings.tokenExpiresAt = 0;
          await this.plugin.saveSettings();
        });
      });
    new Setting(containerEl)
      .setName("Ask before choosing among multiple matches")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.alwaysAskWhenMultiple).onChange(async (value) => {
        this.plugin.settings.alwaysAskWhenMultiple = value;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName("Use Traditional Chinese for aliases")
      .setDesc("Use the game's Traditional Chinese title when available; otherwise convert Simplified Chinese characters.")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.aliasesInTraditionalChinese).onChange(async (value) => {
        this.plugin.settings.aliasesInTraditionalChinese = value;
        await this.plugin.saveSettings();
      }));
  }
}
