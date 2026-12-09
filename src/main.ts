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
} from "./daily-notes/activity";
import {
  DEFAULT_METADATA_SETTINGS,
  MetadataFiller,
  MetadataSettings,
  normalizeMetadataSettings
} from "./metadata/metadata";
import { ProgressTracker } from "./progress/progress";
import { registerDailyTaskFormatting } from "./daily-notes/daily-tasks";
import { registerJournalsView } from "./daily-notes/journals-view";
import { registerTodayView } from "./daily-notes/today-view";
import { DEFAULT_TIMELINE_FOLDER, normalizeTimelineFolder } from "./timeline/timeline-notes";
import { PropertyHistoryCleaner } from "./organizer/property-cleanup";
import {
  DEFAULT_TEXT_NORMALIZATION_RULES,
  normalizeFullWidthCharacters,
  normalizeTextNormalizationRules,
  TextNormalizationRule
} from "./text-normalization/text-normalization";
import { registerGameLibraryView } from "./media-library/library-view";
import { DEFAULT_GAME_LIBRARY_SETTINGS, GameLibrarySettings, GameLibrarySync, normalizeGameLibrarySettings, renderGameLibrarySettings } from "./media-library/sync";
import { Organizer } from "./organizer/organizer";
import { registerNativeLinkRanking } from "./cover-preview/native-link-ranking";
import { registerNativeLinkThumbnails } from "./cover-preview/native-link-suggestions";
import { CoverPreview } from "./cover-preview/cover-preview";
import { registerReuseNoteTabs } from "./workspace-navigation/reuse-note-tabs";

const TEXT_NORMALIZATION_RULES_CONFIG_PATH = "config/text-normalization-rules.json";
const LEGACY_QUESTION_NOTE_TARGET_FOLDERS = new Set(["💬 Chats", "🍵 Mindset/Topics"]);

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
  embeddedImageFolderMappings: FolderMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

interface ObsidianEveSettings extends ActivitySettings, MetadataSettings, GameLibrarySettings {
  coverField: string;
  imagesSourceFolder: string;
  textNormalizationRules: TextNormalizationRule[];
  folderMappings: FolderMapping[];
  embeddedImageFolderMappings: FolderMapping[];
  timelineFolder: string;
  noteRelationMappings: RelationMapping[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

const DEFAULT_SETTINGS: ObsidianEveSettings = {
  coverField: "cover",
  imagesSourceFolder: "",
  textNormalizationRules: [...DEFAULT_TEXT_NORMALIZATION_RULES],
  folderMappings: [],
  embeddedImageFolderMappings: [],
  timelineFolder: DEFAULT_TIMELINE_FOLDER,
  noteRelationMappings: [
  ],
  questionNoteTargetFolder: "",
  nounNoteTargetFolder: "",
  ...DEFAULT_ACTIVITY_SETTINGS,
  ...DEFAULT_METADATA_SETTINGS,
  ...DEFAULT_GAME_LIBRARY_SETTINGS
};

export default class ObsidianEvePlugin extends Plugin {
  settings: ObsidianEveSettings = DEFAULT_SETTINGS;
  private progressTracker!: ProgressTracker;

  async onload(): Promise<void> {
    await this.loadSettings();
    new CoverPreview(this, () => this.settings.coverField).register();
    registerDailyTaskFormatting(this, this.app);
    registerJournalsView(this);
    registerTodayView(this, () => this.settings.coverField, () => this.settings.timelineFolder);
    registerNativeLinkRanking(this);
    registerNativeLinkThumbnails(this, () => this.settings.coverField);
    registerReuseNoteTabs(this);

    this.addCommand({
      id: "organize-vault-files",
      name: "Organize vault files",
      callback: () => void new Organizer(this.app, this.settings).organizeFiles()
    });
    this.addRibbonIcon("folder-cog", "Organize vault files", () => void new Organizer(this.app, this.settings).organizeFiles());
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
      folderMappings: this.normalizeFolderMappings(source.folderMappings),
      embeddedImageFolderMappings: organizerDefaults.embeddedImageFolderMappings,
      timelineFolder: normalizeTimelineFolder(source.timelineFolder),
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
      embeddedImageFolderMappings: [...DEFAULT_SETTINGS.embeddedImageFolderMappings],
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
        embeddedImageFolderMappings: Array.isArray(parsed.embeddedImageFolderMappings)
          ? this.normalizeFolderMappings(parsed.embeddedImageFolderMappings)
          : fallback.embeddedImageFolderMappings,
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

  private normalizeFolderMappings(mappings: unknown): FolderMapping[] {
    return Array.isArray(mappings)
      ? mappings.filter((mapping): mapping is FolderMapping =>
        typeof mapping?.noteFolder === "string" && typeof mapping?.targetFolder === "string")
      : [];
  }

  async saveSettings(): Promise<void> {
    const { embeddedImageFolderMappings: _embeddedImageFolderMappings, ...settings } = this.settings;
    await this.saveData(settings);
  }

  async saveEmbeddedImageFolderMappings(): Promise<void> {
    const mappings = this.normalizeFolderMappings(this.settings.embeddedImageFolderMappings);
    this.settings.embeddedImageFolderMappings = mappings;
    if (!this.manifest.dir) {
      await this.saveData(this.settings);
      return;
    }
    const path = normalizePath(`${this.manifest.dir}/config/organizer-rules.json`);
    try {
      let config: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(await this.app.vault.adapter.read(path));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) config = parsed as Record<string, unknown>;
      } catch { /* Create the config file when it does not exist. */ }
      await this.app.vault.adapter.write(path, `${JSON.stringify({ ...config, embeddedImageFolderMappings: mappings }, null, 2)}\n`);
    } catch (error) {
      console.error("Obsidian Manager could not save embedded image rules:", error);
      new Notice("Could not save embedded image rules.");
    }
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

    const dailyDashboard = this.renderSection(
      containerEl,
      "Daily Dashboard",
      "Configure the Markdown source used by the timeline and dashboard."
    );
    this.renderDailyDashboardSettings(dailyDashboard);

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

    this.renderEmbeddedImageFolderMappings(containerEl);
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

  private renderDailyDashboardSettings(containerEl: HTMLElement): void {
    new Setting(containerEl)
      .setName("Timeline folder")
      .setDesc("Vault-relative folder containing monthly timeline notes named YYYYMM.md.")
      .addText((text) => text.setPlaceholder(DEFAULT_TIMELINE_FOLDER).setValue(this.plugin.settings.timelineFolder).onChange(async (value) => {
        this.plugin.settings.timelineFolder = normalizeTimelineFolder(value);
        await this.plugin.saveSettings();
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

  private renderEmbeddedImageFolderMappings(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Embedded image rules" });
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Move root-level images embedded in notes from a matching folder. Rules are stored in config/organizer-rules.json."
    });
    for (const [index, mapping] of this.plugin.settings.embeddedImageFolderMappings.entries()) {
      new Setting(containerEl)
        .setName(`Embedded image rule ${index + 1}`)
        .setDesc("Match a note folder with its target image folder.")
        .addText((text) => text.setPlaceholder("Note folder").setValue(mapping.noteFolder).onChange(async (value) => {
          mapping.noteFolder = value.trim(); await this.plugin.saveEmbeddedImageFolderMappings();
        }))
        .addText((text) => text.setPlaceholder("Image target folder").setValue(mapping.targetFolder).onChange(async (value) => {
          mapping.targetFolder = value.trim(); await this.plugin.saveEmbeddedImageFolderMappings();
        }))
        .addExtraButton((button) => button.setIcon("trash").setTooltip("Delete rule").onClick(async () => {
          this.plugin.settings.embeddedImageFolderMappings.splice(index, 1);
          await this.plugin.saveEmbeddedImageFolderMappings();
          this.display();
        }));
    }
    new Setting(containerEl)
      .setName("Add embedded image rule")
      .setDesc("Create another note-folder and image-folder mapping.")
      .addButton((button) => button.setButtonText("Add rule").onClick(async () => {
        this.plugin.settings.embeddedImageFolderMappings.push({ noteFolder: "", targetFolder: "" });
        await this.plugin.saveEmbeddedImageFolderMappings();
        this.display();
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
