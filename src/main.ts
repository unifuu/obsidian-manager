import {
  App,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  setIcon,
  Setting,
  TFile,
  TextComponent,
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
import { registerDevsView } from "./devs-dashboard/devs-view";
import { registerJournalsView } from "./daily-notes/journals-view";
import { registerTodayView } from "./daily-notes/today-view";
import { DEFAULT_TIMELINE_FOLDER, normalizeTimelineFolder } from "./timeline/timeline-notes";
import { FolderColorRule, normalizeColorFolder, normalizeFolderColorRules } from "./timeline/folder-colors";
import { renderFolderColorSettings } from "./timeline/folder-color-settings";
import { renderRuleSettingsList } from "./settings/rule-settings-list";
import { RuleSettingsNavigation } from "./settings/rule-settings-navigation";
import { LocalSettingsWriter } from "./settings/local-settings-writer";
import { addVaultFolderSuggest } from "./settings/settings-input-suggest";
import { PropertyHistoryCleaner } from "./organizer/property-cleanup";
import {
  DEFAULT_TEXT_NORMALIZATION_RULES,
  normalizeFullWidthCharacters,
  normalizeTextNormalizationRules,
  TextNormalizationRule
} from "./text-normalization/text-normalization";
import { registerGameLibraryView } from "./media-library/library-view";
import type { MediaFolderSetting } from "./media-library/library-notes";
import { registerScheduleView } from "./schedule/schedule-view";
import { DEFAULT_GAME_LIBRARY_SETTINGS, GameLibrarySettings, GameLibrarySync, normalizeGameLibrarySettings, renderGameLibraryCredentialSettings, renderGameLibrarySettings, renderMediaLibraryFolderSettings } from "./media-library/sync";
import { Organizer } from "./organizer/organizer";
import { registerNativeLinkRanking } from "./cover-preview/native-link-ranking";
import { registerNativeLinkThumbnails } from "./cover-preview/native-link-suggestions";
import { CoverPreview } from "./cover-preview/cover-preview";
import { registerReuseNoteTabs } from "./workspace-navigation/reuse-note-tabs";
import { registerNoteLinkEmoji } from "./note-link-emoji/note-link-emoji";

const TEXT_NORMALIZATION_RULES_CONFIG_PATH = "config/text-normalization-rules.json";
const LEGACY_QUESTION_NOTE_TARGET_FOLDERS = new Set(["💬 Chats", "🍵 Mindset/Topics"]);

function addVaultFolderSetting(
  app: App, text: TextComponent, value: string, placeholder: string, save: (value: string) => void | Promise<void>
): void {
  text.setPlaceholder(placeholder).setValue(value).onChange(value => { void save(value); });
  addVaultFolderSuggest(app, text, value => { void save(value); });
}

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
  timelineFolderColors: FolderColorRule[];
  timelineColorsFolder: string;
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
  timelineFolderColors: [],
  timelineColorsFolder: "",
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
  private readonly settingsWriter = new LocalSettingsWriter(() => this.loadData(), patch => this.saveData(patch));

  async onload(): Promise<void> {
    await this.loadSettings();
    new CoverPreview(this, () => this.settings.coverField).register();
    registerDailyTaskFormatting(this, this.app);
    registerJournalsView(this);
    registerDevsView(this);
    const getTimelineColors = () => ({
      folder: this.settings.timelineColorsFolder,
      rules: this.settings.timelineFolderColors
    });
    registerTodayView(this, () => this.settings.coverField, () => this.settings.timelineFolder, getTimelineColors);
    registerNativeLinkRanking(this);
    registerNativeLinkThumbnails(this, () => this.settings.coverField);
    registerReuseNoteTabs(this);
    registerNoteLinkEmoji(this);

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
    const getMediaFolder: MediaFolderSetting = kind => ({
      game: this.settings.psnGameFolder,
      movie: this.settings.movieLibraryFolder,
      anime: this.settings.animeLibraryFolder,
      book: this.settings.bookLibraryFolder
    })[kind];
    const openSchedule = registerScheduleView(this, getMediaFolder, () => this.settings.coverField, getTimelineColors);
    registerGameLibraryView(this, {
      getFolder: getMediaFolder,
      openSchedule,
      getCoverField: () => this.settings.coverField,
      openProgress: (file) => this.progressTracker.openMediaNote(file),
      canSync: () => gameLibrarySync.canSync(),
      sync: () => { void gameLibrarySync.sync(); },
      syncSteam: () => { void gameLibrarySync.syncSteam(); },
      importNintendo: () => gameLibrarySync.importNintendo()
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
      timelineFolderColors: normalizeFolderColorRules(source.timelineFolderColors),
      timelineColorsFolder: typeof source.timelineColorsFolder === "string" ? normalizeColorFolder(source.timelineColorsFolder) : "",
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
    const { embeddedImageFolderMappings, timelineFolderColors, timelineColorsFolder, ...settings } = this.settings;
    await this.settingsWriter.save(settings);
  }

  async saveTimelineColorSettings(patch: Partial<Pick<ObsidianEveSettings, "timelineFolderColors" | "timelineColorsFolder">>): Promise<void> {
    Object.assign(this.settings, patch);
    const snapshot = patch.timelineFolderColors
      ? { ...patch, timelineFolderColors: patch.timelineFolderColors.map(rule => ({ ...rule })) }
      : patch;
    try {
      await this.settingsWriter.save(snapshot);
    } catch (error) {
      console.error("Obsidian Manager could not save timeline color settings:", error);
      new Notice("Could not save timeline color settings.");
    }
  }

  async saveEmbeddedImageFolderMappings(): Promise<void> {
    const mappings = this.normalizeFolderMappings(this.settings.embeddedImageFolderMappings);
    if (!this.manifest.dir) {
      await this.settingsWriter.save({ embeddedImageFolderMappings: mappings });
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
    const navigation = new RuleSettingsNavigation(containerEl);
    const main = navigation.mainEl;
    this.renderSettingsSearch(main);

    const organizer = this.renderSection(main, "Organizer");
    this.renderOrganizerSettings(organizer, navigation);

    const dailyDashboard = this.renderSection(main, "Daily Dashboard");
    this.renderDailyDashboardSettings(dailyDashboard, navigation);

    const normalization = this.renderSection(main, "Text normalization");
    navigation.addPage(normalization, "Conversion rules", "Manage the character replacement list.",
      page => this.renderTextNormalizationSettings(page));

    const metadata = this.renderSection(main, "Metadata filling");
    this.renderMetadataSettings(metadata, navigation);

    const gameLibrary = this.renderSection(main, "Media Library");
    navigation.addPage(gameLibrary, "Media folders", "Choose the folders for game, movie, anime, and book notes.",
      page => renderMediaLibraryFolderSettings(page, this.app, this.plugin.settings, () => this.plugin.saveSettings()));
    navigation.addPage(gameLibrary, "Game platform credentials", "Configure PlayStation authentication and the Steam API key.",
      page => renderGameLibraryCredentialSettings(page, this.app, this.plugin.settings, () => this.plugin.saveSettings()));
    renderGameLibrarySettings(gameLibrary);
  }

  private renderSection(containerEl: HTMLElement, title: string): HTMLDivElement {
    const section = containerEl.createDiv({ cls: "obsidian-eve-settings-section" });
    section.createEl("h2", { text: title });
    return section.createDiv({ cls: "obsidian-eve-settings-frame" });
  }

  private renderSettingsSearch(containerEl: HTMLElement): void {
    const search = containerEl.createDiv({ cls: "obsidian-eve-settings-search" });
    const field = search.createDiv({ cls: "obsidian-eve-settings-search-field" });
    setIcon(field.createSpan({ cls: "obsidian-eve-settings-search-icon", attr: { "aria-hidden": "true" } }), "search");
    const input = field.createEl("input", {
      type: "search",
      placeholder: "Search Manager settings…",
      attr: { "aria-label": "Search Manager settings" }
    });
    const empty = containerEl.createDiv({
      cls: "obsidian-eve-settings-search-empty",
      text: "No settings match your search."
    });
    empty.hidden = true;

    input.addEventListener("input", () => {
      const query = input.value.trim().toLocaleLowerCase();
      let hasMatches = false;
      for (const section of Array.from(containerEl.querySelectorAll<HTMLElement>(":scope > .obsidian-eve-settings-section"))) {
        const sectionMatches = section.querySelector("h2")?.textContent?.toLocaleLowerCase().includes(query) ?? false;
        const frame = section.querySelector<HTMLElement>(":scope > .obsidian-eve-settings-frame");
        if (!frame || !query || sectionMatches) {
          section.hidden = false;
          for (const child of Array.from(frame?.children ?? [])) (child as HTMLElement).hidden = false;
          hasMatches = true;
          continue;
        }

        const groups: HTMLElement[][] = [];
        for (const child of Array.from(frame.children) as HTMLElement[]) {
          if (child.tagName === "H3" || !groups.length) groups.push([]);
          groups.at(-1)?.push(child);
        }
        let sectionHasMatch = false;
        for (const group of groups) {
          const heading = group.find(child => child.tagName === "H3");
          const headingMatches = heading?.textContent?.toLocaleLowerCase().includes(query) ?? false;
          const matchingItems = group.filter(child => child !== heading && child.textContent?.toLocaleLowerCase().includes(query));
          const groupMatches = headingMatches || matchingItems.length > 0;
          for (const child of group) {
            child.hidden = !groupMatches || (!headingMatches && child !== heading && !matchingItems.includes(child));
          }
          if (groupMatches) sectionHasMatch = true;
        }
        section.hidden = !sectionHasMatch;
        if (sectionHasMatch) hasMatches = true;
      }
      empty.hidden = hasMatches;
    });
  }

  private renderOrganizerSettings(containerEl: HTMLElement, navigation: RuleSettingsNavigation): void {
    navigation.addPage(containerEl, "Property rules", "Route root-level notes by matching frontmatter references.",
      page => this.renderRelationMappings(page));
    this.renderRootNoteTargets(containerEl);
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

    navigation.addPage(containerEl, "Embedded image rules", "Choose destinations for images embedded in notes.",
      page => this.renderImageMappings(page, this.plugin.settings.embeddedImageFolderMappings, "Embedded image rule",
        "Rules are saved in config/organizer-rules.json.", () => this.plugin.saveEmbeddedImageFolderMappings()));
    navigation.addPage(containerEl, "Cover image rules", "Choose destinations for note cover images.",
      page => this.renderImageMappings(page, this.plugin.settings.folderMappings, "Cover image rule",
        "Map a note folder to a destination for its root-level cover images.", () => this.plugin.saveSettings()));
  }

  private renderTextNormalizationSettings(containerEl: HTMLElement): void {
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "Rules are saved in config/text-normalization-rules.json. The Japanese long-vowel mark (ー) is preserved inside Japanese words."
    });
    renderRuleSettingsList(containerEl, this.plugin.settings.textNormalizationRules, {
      empty: "No conversion rules added.",
      create: () => ({ from: "", to: "" }),
      save: () => this.plugin.saveTextNormalizationRules(),
      render: (setting, rule, index) => setting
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
    });
  }

  private renderDailyDashboardSettings(containerEl: HTMLElement, navigation: RuleSettingsNavigation): void {
    new Setting(containerEl)
      .setName("Timeline folder")
      .setDesc("Vault-relative folder containing monthly timeline notes named YYYYMM.md.")
      .addText((text) => addVaultFolderSetting(this.app, text, this.plugin.settings.timelineFolder, DEFAULT_TIMELINE_FOLDER, async (value) => {
        this.plugin.settings.timelineFolder = normalizeTimelineFolder(value);
        await this.plugin.saveSettings();
      }));
    navigation.addPage(containerEl, "Folder colors", "Set Timeline colors and emoji for notes in specific folders.",
      page => renderFolderColorSettings(page, this.app, {
        rules: this.plugin.settings.timelineFolderColors,
        getColorsFolder: () => this.plugin.settings.timelineColorsFolder,
        saveColorsFolder: folder => this.plugin.saveTimelineColorSettings({ timelineColorsFolder: folder }),
        saveRules: () => this.plugin.saveTimelineColorSettings({ timelineFolderColors: this.plugin.settings.timelineFolderColors })
      }));
  }

  private renderImageMappings(
    containerEl: HTMLElement, mappings: FolderMapping[], label: string, description: string, save: () => Promise<void>
  ): void {
    containerEl.createEl("p", { cls: "setting-item-description", text: description });
    renderRuleSettingsList(containerEl, mappings, {
      empty: "No image rules added.",
      create: () => ({ noteFolder: "", targetFolder: "" }),
      save,
      render: (setting, mapping, index) => setting
        .setName(`${label} ${index + 1}`)
        .addText(text => addVaultFolderSetting(this.app, text, mapping.noteFolder, "Note folder", async value => {
          mapping.noteFolder = value.trim();
          await save();
        }))
        .addText(text => addVaultFolderSetting(this.app, text, mapping.targetFolder, "Image target folder", async value => {
          mapping.targetFolder = value.trim();
          await save();
        }))
    });
  }

  private renderRelationMappings(containerEl: HTMLElement): void {
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: "The first matching property rule takes priority over other root-note routing rules."
    });
    renderRuleSettingsList(containerEl, this.plugin.settings.noteRelationMappings, {
      empty: "No property rules added.",
      create: () => ({ property: "", targetFolder: "" }),
      save: () => this.plugin.saveSettings(),
      render: (setting, mapping, index) => setting
        .setName(`Property rule ${index + 1}`)
        .addText(text => text.setPlaceholder("Property, e.g. studio").setValue(mapping.property).onChange(async value => {
          mapping.property = value.trim();
          await this.plugin.saveSettings();
        }))
        .addText(text => addVaultFolderSetting(this.app, text, mapping.targetFolder, "Target folder", async value => {
          mapping.targetFolder = value.trim();
          await this.plugin.saveSettings();
        }))
    });
  }

  private renderRootNoteTargets(containerEl: HTMLElement): void {
    containerEl.createEl("h3", { text: "Root-note fallbacks" });
    new Setting(containerEl)
      .setName("Question-note target folder")
      .setDesc("Destination for unmatched root-level notes whose filenames end in a question mark. Leave empty to skip.")
      .addText((text) => addVaultFolderSetting(this.app, text, this.plugin.settings.questionNoteTargetFolder, "Questions", async (value) => {
        this.plugin.settings.questionNoteTargetFolder = value.trim(); await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName("Noun-note target folder")
      .setDesc("Destination for remaining root-level notes that do not match a property rule or question. Leave empty to skip.")
      .addText((text) => addVaultFolderSetting(this.app, text, this.plugin.settings.nounNoteTargetFolder, "Nouns", async (value) => {
        this.plugin.settings.nounNoteTargetFolder = value.trim(); await this.plugin.saveSettings();
      }));
  }

  private renderMetadataSettings(containerEl: HTMLElement, navigation: RuleSettingsNavigation): void {
    navigation.addPage(containerEl, "Catalog credentials", "Configure IGDB and TMDB access.",
      page => this.renderCatalogCredentialSettings(page));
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
  }

  private renderCatalogCredentialSettings(containerEl: HTMLElement): void {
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
    containerEl.createEl("p", {
      cls: "setting-item-description obsidian-eve-settings-attribution",
      text: "This product uses the TMDB API but is not endorsed or certified by TMDB."
    });
  }
}
