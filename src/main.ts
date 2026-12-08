import {
  App,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  getFrontMatterInfo,
  normalizePath,
  parseYaml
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
import { registerJournalsView } from "./journals-view";
import { registerTodayView } from "./today-view";
import { PropertyHistoryCleaner } from "./property-cleanup";
import {
  DEFAULT_TEXT_NORMALIZATION_RULES,
  normalizeFullWidthCharacters,
  normalizeTextNormalizationRules,
  TextNormalizationRule
} from "./text-normalization";
import { registerGameLibraryView } from "./game-library/library-view";
import { DEFAULT_GAME_LIBRARY_SETTINGS, GameLibrarySettings, GameLibrarySync, normalizeGameLibrarySettings, renderGameLibrarySettings } from "./game-library/sync";
import { planRootNoteMoves } from "./organizer-notes";
import { isRootLevelVaultPath, isVaultPathInFolder } from "./organizer-images";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
const SHOW_DELAY_MS = 250;
const HIDE_DELAY_MS = 120;
const QUESTION_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Question.md";
const LEGACY_TOPIC_NOTE_TEMPLATE_PATH = "☁️ Infras/Templates/💬 Topic.md";
const DEFAULT_NOUN_NOTE_TARGET_FOLDER = "🍵 Mindset/Nouns";
const TEXT_NORMALIZATION_RULES_CONFIG_PATH = "config/text-normalization-rules.json";
const LEGACY_QUESTION_NOTE_TARGET_FOLDERS = new Set(["💬 Chats", "🍵 Mindset/Topics"]);

interface FolderMapping {
  noteFolder: string;
  targetFolder: string;
}

const EMBEDDED_IMAGE_FOLDER_MAPPINGS: readonly FolderMapping[] = [
  { noteFolder: "🍵 Mindset", targetFolder: "☁️ Infras/Assets/Mindset" },
  { noteFolder: "Clips", targetFolder: "☁️ Infras/Assets/Clips" },
  { noteFolder: "💻 Devs", targetFolder: "☁️ Infras/Assets/Devs" },
  { noteFolder: "Games", targetFolder: "☁️ Infras/Assets/Games" },
  { noteFolder: "Animes", targetFolder: "☁️ Infras/Assets/Animes" },
  { noteFolder: "Journals", targetFolder: "☁️ Infras/Assets/Journals" },
  { noteFolder: "Books", targetFolder: "☁️ Infras/Assets/Books" }
];

interface RelationMapping {
  property: string;
  targetFolder: string;
}

interface OrganizerRuleDefaults {
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

interface ObsidianEveSettings extends ActivitySettings, MetadataSettings, GameLibrarySettings {
  coverField: string;
  imagesSourceFolder: string;
  textNormalizationRules: TextNormalizationRule[];
  folderMappings: FolderMapping[];
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

const DEFAULT_SETTINGS: ObsidianEveSettings = {
  coverField: "cover",
  imagesSourceFolder: "",
  textNormalizationRules: [...DEFAULT_TEXT_NORMALIZATION_RULES],
  folderMappings: [],
  noteRelationMappings: [
  ],
  questionNoteTargetFolder: "🍵 Mindset/Questions",
  nounNoteTargetFolder: DEFAULT_NOUN_NOTE_TARGET_FOLDER,
  ...DEFAULT_ACTIVITY_SETTINGS,
  ...DEFAULT_METADATA_SETTINGS,
  ...DEFAULT_GAME_LIBRARY_SETTINGS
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
  private previewGeneration = 0;
  private progressTracker!: ProgressTracker;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.installHoverPreview();
    registerDailyTaskFormatting(this, this.app);
    registerJournalsView(this);
    registerTodayView(this, () => this.settings);

    this.addCommand({
      id: "organize-vault-files",
      name: "Organize vault files",
      callback: () => void this.organizeFiles()
    });
    this.addRibbonIcon("folder-cog", "Organize vault files", () => void this.organizeFiles());
    this.addRibbonIcon("languages", "Convert full-width characters to ASCII", () => this.convertFullWidthCharacters());
    this.addCommand({
      id: "convert-full-width-characters",
      name: "Convert full-width characters to ASCII",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) return false;
        if (!checking) this.convertFullWidthCharacters();
        return true;
      }
    });
    const propertyHistoryCleaner = new PropertyHistoryCleaner(this.app);
    this.addCommand({
      id: "clean-unused-property-history",
      name: "Organizer: clean unused property history",
      callback: () => void propertyHistoryCleaner.open()
    });
    this.progressTracker = new ProgressTracker(this.app);
    this.addRibbonIcon("pie-chart", "Open manager panel", () => this.openContextualProgress());
    this.addCommand({
      id: "log-activity-time",
      name: "Open manager panel",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        const frontmatter = file ? this.app.metadataCache.getFileCache(file)?.frontmatter ?? {} : {};
        if (!(file instanceof TFile) || !isDailyNote(frontmatter)) return false;
        if (!checking) this.openActivityModal(file);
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
    this.progressTracker.register(this);
    const gameLibrarySync = new GameLibrarySync(this.app, () => this.settings);
    gameLibrarySync.register(this);
    registerGameLibraryView(this, {
      getFolder: (kind) => ({ game: this.settings.psnGameFolder, movie: this.settings.movieLibraryFolder, anime: this.settings.animeLibraryFolder, book: this.settings.bookLibraryFolder })[kind],
      getCoverField: () => this.settings.coverField,
      openProgress: (file) => this.progressTracker.openMediaNote(file),
      canSync: () => gameLibrarySync.canSync(),
      sync: () => { void gameLibrarySync.sync(); }
    });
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

  private convertFullWidthCharacters(): void {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Open a Markdown note to convert full-width characters.");
      return;
    }

    const { editor } = view;
    const selectedText = editor.getSelection();
    const source = selectedText || editor.getValue();
    const converted = normalizeFullWidthCharacters(source, this.settings.textNormalizationRules);

    if (converted === source) {
      new Notice("No full-width characters found.");
      return;
    }

    if (selectedText) {
      editor.replaceSelection(converted);
      new Notice("Converted full-width characters in the selection.");
    } else {
      editor.setValue(converted);
      new Notice("Converted full-width characters in the note.");
    }
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData() as Partial<ObsidianEveSettings> | null;
    const legacy = saved ? null : await this.loadLegacyOrganizerSettings();
    const organizerDefaults = await this.loadOrganizerRuleDefaults();
    const textNormalizationRules = await this.loadTextNormalizationRules();
    const activityLegacy = await this.loadLegacyActivitySettings();
    const metadataLegacy = await this.loadLegacyMetadataSettings();
    const source = { ...(legacy ?? {}), ...(saved ?? {}) };
    const activity = normalizeActivitySettings(source.activities ? source : activityLegacy);
    const hasMetadataSettings = Object.prototype.hasOwnProperty.call(source, "twitchClientId")
      || Object.prototype.hasOwnProperty.call(source, "tmdbApiKey");
    const metadata = normalizeMetadataSettings(hasMetadataSettings ? source : metadataLegacy);
    const configuredQuestionTarget = typeof source.questionNoteTargetFolder === "string"
      ? source.questionNoteTargetFolder
      : organizerDefaults.questionNoteTargetFolder;
    const needsQuestionTargetMigration = typeof source.nounNoteTargetFolder !== "string"
      && LEGACY_QUESTION_NOTE_TARGET_FOLDERS.has(configuredQuestionTarget)
      && !LEGACY_QUESTION_NOTE_TARGET_FOLDERS.has(organizerDefaults.questionNoteTargetFolder);
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...organizerDefaults,
      ...source,
      textNormalizationRules,
      folderMappings: Array.isArray(source.folderMappings) ? source.folderMappings : DEFAULT_SETTINGS.folderMappings,
      noteRelationMappings: this.normalizeRelationMappings(
        Array.isArray(source.noteRelationMappings) ? source.noteRelationMappings : organizerDefaults.noteRelationMappings
      ),
      nounNoteTargetFolder: typeof source.nounNoteTargetFolder === "string"
        ? source.nounNoteTargetFolder : organizerDefaults.nounNoteTargetFolder,
      questionNoteTargetFolder: needsQuestionTargetMigration
        ? organizerDefaults.questionNoteTargetFolder
        : configuredQuestionTarget,
      ...activity,
      ...metadata,
      ...normalizeGameLibrarySettings(source)
    };
    const needsActivityMigration = !Array.isArray(saved?.activities) && activityLegacy !== null;
    const needsActivityRemoval = Array.isArray(source.activities)
      && source.activities.some((activity) => activity?.property === "📚" || activity?.property === "🎮" || activity?.property === "📺" || activity?.property === "💻");
    const needsMetadataMigration = !hasMetadataSettings && metadataLegacy !== null;
    if ((!saved && legacy) || needsActivityMigration || needsActivityRemoval || needsMetadataMigration || needsQuestionTargetMigration) await this.saveSettings();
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
      nounNoteTargetFolder: DEFAULT_SETTINGS.nounNoteTargetFolder,
      questionNoteTargetFolder: DEFAULT_SETTINGS.questionNoteTargetFolder
    };
    if (!this.manifest.dir) return fallback;
    try {
      const path = normalizePath(`${this.manifest.dir}/config/organizer-rules.json`);
      const parsed = JSON.parse(await this.app.vault.adapter.read(path)) as Partial<OrganizerRuleDefaults>;
      return {
        noteRelationMappings: Array.isArray(parsed.noteRelationMappings)
          ? parsed.noteRelationMappings.filter((mapping): mapping is RelationMapping =>
            typeof mapping?.property === "string" && typeof mapping?.targetFolder === "string")
          : fallback.noteRelationMappings,
        nounNoteTargetFolder: typeof parsed.nounNoteTargetFolder === "string"
          ? parsed.nounNoteTargetFolder : fallback.nounNoteTargetFolder,
        questionNoteTargetFolder: typeof parsed.questionNoteTargetFolder === "string"
          ? parsed.questionNoteTargetFolder
          : fallback.questionNoteTargetFolder
      };
    } catch {
      return fallback;
    }
  }

  private async loadTextNormalizationRules(): Promise<TextNormalizationRule[]> {
    if (!this.manifest.dir) return [...DEFAULT_TEXT_NORMALIZATION_RULES];
    try {
      const path = normalizePath(`${this.manifest.dir}/${TEXT_NORMALIZATION_RULES_CONFIG_PATH}`);
      const parsed = JSON.parse(await this.app.vault.adapter.read(path)) as { textNormalizationRules?: unknown };
      return normalizeTextNormalizationRules(parsed.textNormalizationRules);
    } catch {
      return [...DEFAULT_TEXT_NORMALIZATION_RULES];
    }
  }

  async saveTextNormalizationRules(): Promise<void> {
    const rules = normalizeTextNormalizationRules(this.settings.textNormalizationRules);
    if (!this.manifest.dir) {
      await this.saveSettings();
      return;
    }
    const path = normalizePath(`${this.manifest.dir}/${TEXT_NORMALIZATION_RULES_CONFIG_PATH}`);
    try {
      await this.app.vault.adapter.write(path, `${JSON.stringify({ textNormalizationRules: rules }, null, 2)}\n`);
    } catch (error) {
      console.error("Obsidian Manager could not save text normalization rules:", error);
      new Notice("Could not save text normalization rules.");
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
    this.openActivityModal(file);
  }

  private openContextualProgress(): void {
    const file = this.app.workspace.getActiveFile();
    if (!(file instanceof TFile)) {
      new Notice("Open a daily note, game, or book note first.");
      return;
    }
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    if (isDailyNote(frontmatter)) {
      this.openActivityModal(file);
      return;
    }
    if (!this.progressTracker.openActiveNote()) new Notice("This note does not support daily planning or progress tracking.");
  }

  private openActivityModal(file: TFile): void {
    new ActivityModal(this.app, file, this.settings.coverField).open();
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
    const generation = this.previewGeneration;
    this.showTimer = window.setTimeout(() => {
      const preview = this.preview;
      if (!preview || !this.isCurrentPreview(link, generation)) return;
      const target = link.getAttribute("data-href") ?? link.textContent?.trim();
      const note = target ? this.resolveNote(target) : null;
      const cover = note ? this.coverUrl(note) : null;
      if (!note || !cover) return this.hidePreview();
      const noteName = note.basename;

      preview.empty();
      const image = preview.createEl("img", { attr: { src: cover, alt: `Cover for ${noteName}` } });
      image.addEventListener("error", () => {
        if (this.isCurrentPreview(link, generation)) this.hidePreview();
      }, { once: true });
      image.addEventListener("load", () => {
        if (!this.isCurrentPreview(link, generation)) return;
        if (!this.positionPreview(link)) return this.hidePreview();
        preview.style.display = "block";
      }, { once: true });
      preview.style.display = "none";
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

  private isCurrentPreview(link: HTMLElement, generation: number): boolean {
    return this.previewGeneration === generation
      && this.activeLink === link
      && this.preview !== null
      && link.isConnected;
  }

  private positionPreview(link: HTMLElement): boolean {
    if (!this.preview || !link.isConnected || !link.getClientRects().length) return false;
    const rect = link.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const width = 220;
    const gap = 12;
    const left = rect.right + gap + width <= window.innerWidth - 8
      ? rect.right + gap
      : Math.max(8, rect.left - width - gap);
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - 328));
    this.preview.setCssProps({ left: `${left}px`, top: `${top}px` });
    return true;
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    this.hideTimer = window.setTimeout(() => this.hidePreview(), HIDE_DELAY_MS);
  }

  private hidePreview(): void {
    this.previewGeneration += 1;
    this.clearShowTimer();
    this.clearHideTimer();
    this.activeLink = null;
    if (this.preview) {
      this.preview.style.display = "none";
      this.preview.empty();
      this.preview.style.removeProperty("left");
      this.preview.style.removeProperty("top");
    }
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
    await this.organizeRootNotes(markdownFiles, moves, errors);
    await this.organizeEmbeddedImages(markdownFiles, moves, errors);
    await this.organizeCoverImages(markdownFiles, moves, errors);

    const detail = moves.length ? `\n${moves.map((move) => `• ${move}`).join("\n")}` : "";
    new Notice(`Obsidian Manager moved ${moves.length} file(s).${detail}`, 8000);
    if (errors.length) console.error("Obsidian Manager organization errors:", errors);
  }

  private async organizeRootNotes(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    const plan = planRootNoteMoves(
      files.filter((file) => isRootLevelVaultPath(file.path)),
      this.settings,
      (property, note) => files.some((source) => {
        if (source === note) return false;
        const value = this.app.metadataCache.getFileCache(source)?.frontmatter?.[property];
        return (Array.isArray(value) ? value : [value]).some((item) => {
          const path = extractLinkPath(item);
          return path !== null && this.resolveNote(path, source.path) === note;
        });
      })
    );
    for (const { note, category, targetFolder } of plan) {
      if (!targetFolder) continue;
      await this.moveFile(note, targetFolder, moves, errors);
      if (category === "question" && !isRootLevelVaultPath(note.path)) {
        await this.insertQuestionTemplate(note, errors);
      }
    }
  }

  private async insertQuestionTemplate(file: TFile, errors: string[]): Promise<void> {
    try {
      const template = this.app.vault.getAbstractFileByPath(QUESTION_NOTE_TEMPLATE_PATH)
        ?? this.app.vault.getAbstractFileByPath(LEGACY_TOPIC_NOTE_TEMPLATE_PATH);
      if (!(template instanceof TFile)) {
        errors.push(`${file.path}: question template ${QUESTION_NOTE_TEMPLATE_PATH} was not found.`);
        return;
      }
      const templateContent = await this.app.vault.read(template);
      const templateInfo = getFrontMatterInfo(templateContent);
      if (templateInfo.exists) {
        const templateFrontmatter = parseYaml(templateInfo.frontmatter);
        if (templateFrontmatter && typeof templateFrontmatter === "object" && !Array.isArray(templateFrontmatter)) {
          await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
            for (const [key, value] of Object.entries(templateFrontmatter)) {
              if (frontmatter[key] === undefined) frontmatter[key] = value;
            }
          });
        }
      }
      const templateBody = templateContent.slice(templateInfo.contentStart).trim();
      if (!templateBody) return;
      await this.app.vault.process(file, (content) => {
        const separator = content.trim() ? "\n\n" : "";
        return `${content.replace(/\s*$/, "")}${separator}${templateBody}\n`;
      });
    } catch (error) {
      errors.push(`${file.path}: could not insert question template: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async organizeEmbeddedImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    for (const mapping of EMBEDDED_IMAGE_FOLDER_MAPPINGS) {
      const images = new Set<TFile>();
      for (const note of files.filter((file) => isVaultPathInFolder(file.path, mapping.noteFolder))) {
        for (const embed of this.app.metadataCache.getFileCache(note)?.embeds ?? []) {
          const image = this.app.metadataCache.getFirstLinkpathDest(embed.link, note.path);
          if (isImageFile(image) && isRootLevelVaultPath(image.path)) images.add(image);
        }
      }
      for (const image of images) await this.moveFile(image, mapping.targetFolder, moves, errors);
    }
  }

  private async organizeCoverImages(files: TFile[], moves: string[], errors: string[]): Promise<void> {
    for (const note of files) {
      const mapping = this.settings.folderMappings.find((item) =>
        !item.noteFolder || note.path.startsWith(`${item.noteFolder.replace(/\/$/, "")}/`));
      if (!mapping?.targetFolder) continue;
      const coverPath = extractLinkPath(this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.settings.coverField]);
      if (!coverPath || /^(https?:|data:)/i.test(coverPath)) continue;
      const cover = this.app.metadataCache.getFirstLinkpathDest(coverPath, note.path);
      if (!(cover instanceof TFile) || !isImageFile(cover)) continue;
      if (!isRootLevelVaultPath(cover.path)) continue;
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
    containerEl.addClass("obsidian-eve-settings");

    const organizer = this.renderSection(
      containerEl,
      "Organizer",
      "Choose how Manager organizes root-level images and related notes. Files already inside folders are left untouched."
    );
    this.renderOrganizerSettings(organizer);

    const normalization = this.renderSection(
      containerEl,
      "Text normalization",
      "Manage the character conversions used by the full-width character command."
    );
    this.renderTextNormalizationSettings(normalization);

    const metadata = this.renderSection(
      containerEl,
      "Metadata filling",
      "Configure catalog access and how Manager chooses results for game, anime, book, and movie notes."
    );
    this.renderMetadataSettings(metadata);

    const gameLibrary = this.renderSection(containerEl, "Media Library", "Browse your games, movies, anime, and books. Optionally synchronize PlayStation gameplay data.");
    renderGameLibrarySettings(gameLibrary, this.app, this.plugin.settings, () => this.plugin.saveSettings());
  }

  private renderSection(containerEl: HTMLElement, title: string, description: string): HTMLDivElement {
    const section = containerEl.createDiv({ cls: "obsidian-eve-settings-section" });
    section.createEl("h2", { text: title });
    section.createEl("p", { cls: "setting-item-description", text: description });
    return section;
  }

  private renderOrganizerSettings(containerEl: HTMLElement): void {
    this.renderRelationMappings(containerEl);
    containerEl.createEl("h3", { text: "Image organization" });
    new Setting(containerEl)
      .setName("Cover property")
      .setDesc("Frontmatter property Manager uses to find a local cover image.")
      .addText((text) => text.setValue(this.plugin.settings.coverField).onChange(async (value) => {
        this.plugin.settings.coverField = value.trim() || "cover";
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName("Image organization source")
      .setDesc("Only image files stored directly in the vault root are organized. Images already inside folders are skipped.");

    this.renderFolderMappings(containerEl);
  }

  private renderTextNormalizationSettings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Conversion rules" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Rules are saved in config/text-normalization-rules.json. The Japanese long-vowel mark (ー) is preserved inside Japanese words."
    });
    for (const [index, rule] of this.plugin.settings.textNormalizationRules.entries()) {
      new Setting(containerEl)
        .setName(`Rule ${index + 1}`)
        .setDesc("Replace the first character with the value on the right.")
        .addText((text) => text.setPlaceholder("From").setValue(rule.from).onChange(async (value) => {
          rule.from = Array.from(value)[0] ?? "";
          await this.plugin.saveTextNormalizationRules();
        }))
        .addText((text) => text.setPlaceholder("To").setValue(rule.to).onChange(async (value) => {
          rule.to = value;
          await this.plugin.saveTextNormalizationRules();
        }))
        .addExtraButton((button) => button.setIcon("trash").setTooltip("Delete rule").onClick(async () => {
          this.plugin.settings.textNormalizationRules.splice(index, 1);
          await this.plugin.saveTextNormalizationRules();
          this.display();
        }));
    }
    new Setting(containerEl)
      .setName("Add conversion rule")
      .setDesc("Create another character conversion.")
      .addButton((button) => button.setButtonText("Add rule").onClick(async () => {
        this.plugin.settings.textNormalizationRules.push({ from: "", to: "" });
        await this.plugin.saveTextNormalizationRules();
        this.display();
      }));
  }

  private renderFolderMappings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Cover image rules" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Move root-level cover images for notes in a matching folder to an asset folder."
    });
    for (const [index, mapping] of this.plugin.settings.folderMappings.entries()) {
      new Setting(containerEl)
        .setName(`Cover rule ${index + 1}`)
        .setDesc("Match a note folder with its target image folder.")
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
    new Setting(containerEl)
      .setName("Add cover rule")
      .setDesc("Create another note-folder and image-folder mapping.")
      .addButton((button) => button.setButtonText("Add rule").onClick(async () => {
        this.plugin.settings.folderMappings.push({ noteFolder: "", targetFolder: "" }); await this.plugin.saveSettings(); this.display();
      }));
  }

  private renderRelationMappings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "1. Properties" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Move root-level notes referenced by a configured property. The first matching rule wins, before Questions and Nouns."
    });
    for (const [index, mapping] of this.plugin.settings.noteRelationMappings.entries()) {
      new Setting(containerEl)
        .setName(`Property rule ${index + 1}`)
        .setDesc("Match a frontmatter property with its destination folder.")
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
    new Setting(containerEl)
      .setName("Add property rule")
      .setDesc("Create another property and destination-folder mapping.")
      .addButton((button) => button.setButtonText("Add rule").onClick(async () => {
        this.plugin.settings.noteRelationMappings.push({ property: "", targetFolder: "" }); await this.plugin.saveSettings(); this.display();
      }));

    containerEl.createEl("h3", { text: "2. Questions" });
    new Setting(containerEl)
      .setName("Question-note target folder")
      .setDesc("Destination for unmatched root-level notes whose filenames end in a question mark. Leave empty to skip.")
      .addText((text) => text.setPlaceholder("Questions").setValue(this.plugin.settings.questionNoteTargetFolder).onChange(async (value) => {
        this.plugin.settings.questionNoteTargetFolder = value.trim(); await this.plugin.saveSettings();
      }));

    containerEl.createEl("h3", { text: "3. Nouns" });
    new Setting(containerEl)
      .setName("Noun-note target folder")
      .setDesc("Destination for remaining root-level notes that do not match a property rule or question. Leave empty to skip.")
      .addText((text) => text.setPlaceholder("Nouns").setValue(this.plugin.settings.nounNoteTargetFolder).onChange(async (value) => {
        this.plugin.settings.nounNoteTargetFolder = value.trim(); await this.plugin.saveSettings();
      }));
  }

  private renderMetadataSettings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Catalog credentials" });
    new Setting(containerEl)
      .setName("IGDB Client ID")
      .setDesc("Required together with the Client Secret to fill game metadata.")
      .addText((text) => text.setValue(this.plugin.settings.twitchClientId).onChange(async (value) => {
        this.plugin.settings.twitchClientId = value.trim();
        this.plugin.settings.accessToken = "";
        this.plugin.settings.tokenExpiresAt = 0;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName("IGDB Client Secret")
      .setDesc("Stored only in this vault's local plugin settings.")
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
      .setName("TMDB API Key (v3 auth)")
      .setDesc("Required to fill metadata for movie notes with type: [[🎬]].")
      .addText((text) => {
        text.inputEl.type = "password";
        text.setValue(this.plugin.settings.tmdbApiKey).onChange(async (value) => {
          this.plugin.settings.tmdbApiKey = value.trim();
          await this.plugin.saveSettings();
        });
      });
    containerEl.createEl("h3", { text: "Result preferences" });
    new Setting(containerEl)
      .setName("Ask before choosing among multiple matches")
      .setDesc("Show a result picker whenever a catalog search has more than one match.")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.alwaysAskWhenMultiple).onChange(async (value) => {
        this.plugin.settings.alwaysAskWhenMultiple = value;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName("Use Traditional Chinese for aliases")
      .setDesc("Prefer Hong Kong, Taiwan, or Traditional Chinese titles when catalog data provides them.")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.aliasesInTraditionalChinese).onChange(async (value) => {
        this.plugin.settings.aliasesInTraditionalChinese = value;
        await this.plugin.saveSettings();
      }));
    containerEl.createEl("p", {
      cls: "setting-item-description obsidian-eve-settings-attribution",
      text: "This product uses the TMDB API but is not endorsed or certified by TMDB."
    });
  }
}
