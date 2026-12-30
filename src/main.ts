import type { DashboardAliasPreferences } from "./shared/dashboard-aliases";
import { DEFAULT_PODCASTS_FOLDER, registerPodcastsDashboard } from "./podcasts-dashboard/podcasts-view";
import {
  App,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  setIcon,
  Setting,
  TFile,
  TFolder,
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
import { registerCharactersDashboard } from "./characters-dashboard/characters-view";
import { findDevTemplate, registerDevsLinkCreation } from "./devs-dashboard/dev-link-creation";
import { registerJournalsView } from "./daily-notes/journals-view";
import { registerTodayView } from "./daily-notes/today-view";
import { DashboardIconsModal, DEFAULT_DASHBOARD_SHORTCUTS, normalizeDashboardShortcuts, type DashboardShortcut } from "./daily-notes/dashboard-icons";
import { DEFAULT_INFRAS_FOLDER, registerInfrasView } from "./infras-dashboard/infras-view";
import { registerMediaNotesDashboard } from "./media-dashboards/media-notes-view";
import { refreshMindsetsViews, registerMindsetsView } from "./mindsets-dashboard/mindsets-view";
import { DEFAULT_TIMELINE_FOLDER, normalizeTimelineFolder } from "./timeline/timeline-notes";
import { FolderColorRule, normalizeColorFolder, normalizeFolderColorRules } from "./timeline/folder-colors";
import { renderFolderColorSettings } from "./timeline/folder-color-settings";
import { renderRuleSettingsList } from "./settings/rule-settings-list";
import { RuleSettingsNavigation } from "./settings/rule-settings-navigation";
import { LocalSettingsWriter } from "./settings/local-settings-writer";
import { addVaultFolderSuggest, addVaultTemplateSetting } from "./settings/settings-input-suggest";
import { PropertyHistoryCleaner } from "./organizer/property-cleanup";
import {
  DEFAULT_TEXT_NORMALIZATION_RULES,
  normalizeFullWidthCharacters,
  normalizeTextNormalizationRules,
  TextNormalizationRule
} from "./text-normalization/text-normalization";
import { registerGameLibraryView } from "./media-library/library-view";
import type { MediaFolderSetting } from "./media-library/library-notes";
import { DEFAULT_SCHEDULE_ARTWORK_ROLL_SPEED, SCHEDULE_ARTWORK_ROLL_SPEED_MIN, SCHEDULE_ARTWORK_ROLL_SPEED_MAX, SCHEDULE_ARTWORK_ROLL_SPEED_STEP, normalizeScheduleArtworkRollSpeed, registerScheduleView, type ScheduleArtworkSpeedSetting } from "./schedule/schedule-view";
import { addDashboardRibbonIcon, disableManagerTooltips } from "./shared/dashboard-tooltips";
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
  mindsetsManagedFolders: string[] | null;
  devTemplatePath: string;
  podcastsFolder: string;
  infrasFolder: string;
  infrasPins: string[];
  dashboardShortcuts: DashboardShortcut[];
  dashboardAliases: Record<string, boolean>;
  scheduleArtworkRollSpeed: number;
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
  mindsetsManagedFolders: null,
  devTemplatePath: "",
  podcastsFolder: DEFAULT_PODCASTS_FOLDER,
  infrasFolder: DEFAULT_INFRAS_FOLDER,
  infrasPins: [],
  dashboardShortcuts: [...DEFAULT_DASHBOARD_SHORTCUTS],
  dashboardAliases: {},
  scheduleArtworkRollSpeed: DEFAULT_SCHEDULE_ARTWORK_ROLL_SPEED,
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

  private refreshInfras?: () => void;
  private refreshDashboard?: () => void;
  private refreshCharacters?: () => void;

  refreshCharactersDashboard(): void {
    this.refreshCharacters?.();
  }

  async setDashboardShortcuts(icons: DashboardShortcut[]): Promise<void> {
    await this.settingsWriter.save({ dashboardShortcuts: icons });
    this.settings.dashboardShortcuts = icons;
    this.refreshDashboard?.();
  }

  private readonly artworkSpeedListeners = new Set<() => void>();

  async setScheduleArtworkRollSpeed(speed: number): Promise<void> {
    const normalized = normalizeScheduleArtworkRollSpeed(speed);
    await this.settingsWriter.save({ scheduleArtworkRollSpeed: normalized });
    this.settings.scheduleArtworkRollSpeed = normalized;
    this.artworkSpeedListeners.forEach(listener => listener());
  }

  async setInfrasFolder(value: string): Promise<void> {
    this.settings.infrasFolder = value.trim() ? normalizePath(value.trim()) : DEFAULT_INFRAS_FOLDER;
    this.refreshInfras?.();
    await this.settingsWriter.save({ infrasFolder: this.settings.infrasFolder });
  }

  async onload(): Promise<void> {
    this.register(disableManagerTooltips());
    const settingsReady = this.loadSettings();
    const aliasPreferences: DashboardAliasPreferences = {
      get: viewType => {
        const saved = this.settings.dashboardAliases[viewType];
        if (typeof saved === "boolean") return saved;
        try {
          const legacy = this.app.loadLocalStorage?.(`manager:show-aliases:${viewType}`);
          return legacy !== false && legacy !== "false";
        } catch {
          // Legacy storage is optional. A failed read must not prevent the view from opening.
          return true;
        }
      },
      save: async (viewType, shown) => {
        const previous = this.settings.dashboardAliases[viewType];
        this.settings.dashboardAliases[viewType] = shown;
        try {
          await this.settingsWriter.save({ dashboardAliases: { ...this.settings.dashboardAliases } });
        } catch (error) {
          if (previous === undefined) delete this.settings.dashboardAliases[viewType];
          else this.settings.dashboardAliases[viewType] = previous;
          throw error;
        }
      }
    };
    const openDevsDashboard = registerDevsView(this, aliasPreferences, settingsReady);
    const openPodcasts = registerPodcastsDashboard(this, () => this.settings.podcastsFolder, aliasPreferences, settingsReady);
    await settingsReady;
    new CoverPreview(this, () => this.settings.coverField).register();
    registerDailyTaskFormatting(this, this.app);
    registerJournalsView(this);
    const infras = registerInfrasView(this, {
      getFolder: () => this.settings.infrasFolder,
      saveRenamedFolder: folder => this.setInfrasFolder(folder),
      getPins: () => this.settings.infrasPins,
      savePins: async paths => {
        this.settings.infrasPins = paths;
        await this.settingsWriter.save({ infrasPins: paths });
      }
    });
    this.refreshInfras = infras.refresh;
    registerDevsLinkCreation(this, () => this.settings.devTemplatePath);
    const openMindsetsDashboard = registerMindsetsView(this, () => this.settings.mindsetsManagedFolders);
    const getTimelineColors = () => ({
      folder: this.settings.timelineColorsFolder,
      rules: this.settings.timelineFolderColors
    });
    registerNativeLinkRanking(this);
    registerNativeLinkThumbnails(this, () => this.settings.coverField);
    registerReuseNoteTabs(this);
    registerNoteLinkEmoji(this);

    this.addCommand({
      id: "organize-vault-files",
      name: "Organize vault files",
      callback: () => void new Organizer(this.app, this.settings).organizeFiles()
    });
    addDashboardRibbonIcon(this, "folder-cog", "Organize vault files", () => void new Organizer(this.app, this.settings).organizeFiles());
    addDashboardRibbonIcon(this, "languages", "Convert full-width characters to ASCII", () => this.convertFullWidthCharacters());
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
    addDashboardRibbonIcon(this, "pie-chart", "Open manager panel", () => this.openContextualProgress());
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
    const gameLibrarySync = new GameLibrarySync(this.app, () => this.settings, () => this.saveSettings(), () => this.settings.coverField);
    gameLibrarySync.register(this);
    const getMediaFolder: MediaFolderSetting = kind => ({
      game: this.settings.psnGameFolder,
      anime: this.settings.animeLibraryFolder,
      movie: this.settings.movieLibraryFolder,
      book: this.settings.bookLibraryFolder
    })[kind];
    const scheduleArtworkSpeed: ScheduleArtworkSpeedSetting = {
      getSpeed: () => this.settings.scheduleArtworkRollSpeed,
      subscribe: listener => {
        this.artworkSpeedListeners.add(listener);
        return () => this.artworkSpeedListeners.delete(listener);
      }
    };
    const mediaNoteActions = {
      aliasPreferences,
      getFolder: getMediaFolder,
      getCoverField: () => this.settings.coverField,
      getTimelineColors,
      artworkSpeed: scheduleArtworkSpeed,
      openProgress: (file: TFile) => this.progressTracker.openMediaNote(file),
      fillMetadata: (file: TFile) => new MetadataFiller(this.app, () => this.settings, () => this.saveSettings()).fill(file)
    };
    const openBooks = registerMediaNotesDashboard(this, "book", mediaNoteActions);
    const openGames = registerMediaNotesDashboard(this, "game", mediaNoteActions);
    const openAnime = registerMediaNotesDashboard(this, "anime", mediaNoteActions);
    const openMovies = registerMediaNotesDashboard(this, "movie", mediaNoteActions);
    const charactersDashboard = registerCharactersDashboard(this, {
      getCoverField: () => this.settings.coverField,
      getFolder: () => this.settings.characterLibraryFolder
    });
    const openCharacters = charactersDashboard.open;
    this.refreshCharacters = charactersDashboard.refresh;
    let openMediaLibrary: () => Promise<void> = async () => {};
    const dashboardOpeners = registerTodayView(this, () => this.settings.coverField, () => this.settings.timelineFolder, getTimelineColors, getMediaFolder, {
      mediaLibrary: () => openMediaLibrary(),
      devs: openDevsDashboard,
      characters: openCharacters,
      mindsets: openMindsetsDashboard,
      infras: infras.open,
      books: openBooks,
      anime: openAnime,
      movies: openMovies,
      podcasts: openPodcasts,
      games: openGames
    }, () => this.settings.dashboardShortcuts, scheduleArtworkSpeed);
    this.refreshDashboard = dashboardOpeners.refresh;
    registerScheduleView(this, { game: () => openGames(true), book: () => openBooks(true), anime: () => openAnime(true), movie: () => openMovies(true) }, dashboardOpeners.openScheduler);
    openMediaLibrary = registerGameLibraryView(this, {
      getFolder: getMediaFolder,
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
    const settingsSource = { ...source } as Record<string, unknown>;
    delete settingsSource.devsShowAliases;
    const legacyRollSeconds = settingsSource.scheduleArtworkRollSeconds;
    delete settingsSource.scheduleArtworkRollSeconds;
    const activity = normalizeActivitySettings(source.activities ? source : activityLegacy);
    const hasMetadataSettings = Object.prototype.hasOwnProperty.call(source, "twitchClientId")
      || Object.prototype.hasOwnProperty.call(source, "twitchClientSecret")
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
      ...settingsSource,
      textNormalizationRules,
      folderMappings: this.normalizeFolderMappings(source.folderMappings),
      embeddedImageFolderMappings: organizerDefaults.embeddedImageFolderMappings,
      timelineFolder: normalizeTimelineFolder(source.timelineFolder),
      timelineFolderColors: normalizeFolderColorRules(source.timelineFolderColors),
      timelineColorsFolder: typeof source.timelineColorsFolder === "string" ? normalizeColorFolder(source.timelineColorsFolder) : "",
      dashboardShortcuts: normalizeDashboardShortcuts(source.dashboardShortcuts),
      dashboardAliases: Object.fromEntries(Object.entries(source.dashboardAliases ?? {})
        .filter(([key, value]) => key.startsWith("manager-") && typeof value === "boolean")),

      // Migrate the old seconds-per-roll setting: 30s was the default, so
      // it becomes 1.0x and other values scale from there.
      scheduleArtworkRollSpeed: normalizeScheduleArtworkRollSpeed(
        source.scheduleArtworkRollSpeed
          ?? (typeof legacyRollSeconds === "number" && legacyRollSeconds > 0 ? 30 / legacyRollSeconds : undefined)),
      infrasPins: Array.isArray(source.infrasPins)
        ? [...new Set(source.infrasPins.filter((path): path is string => typeof path === "string" && !!path.trim()))] : [],
      infrasFolder: typeof source.infrasFolder === "string" && source.infrasFolder.trim()
        ? normalizePath(source.infrasFolder.trim()) : DEFAULT_INFRAS_FOLDER,
      podcastsFolder: typeof source.podcastsFolder === "string" && source.podcastsFolder.trim()
        ? normalizePath(source.podcastsFolder.trim()) : DEFAULT_PODCASTS_FOLDER,
      devTemplatePath: typeof source.devTemplatePath === "string" ? source.devTemplatePath.trim() : "",
      mindsetsManagedFolders: Array.isArray(source.mindsetsManagedFolders)
        ? source.mindsetsManagedFolders.filter((folder): folder is string => typeof folder === "string")
        : null,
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
      aliasesInTraditionalChinese: source.aliasesInTraditionalChinese !== false,
      ...normalizeGameLibrarySettings(source)
    };
    for (const [key, fallback, preferred] of [
      ["psnGameFolder", "Games", "🎮 Games"],
      ["bookLibraryFolder", "Books", "📚 Books"],
      ["timelineColorsFolder", "", "☁️ Infras/Options/Colors"]
    ] as const) {
      const value = this.settings[key];
      if (value === fallback && (!value || !this.app.vault.getAbstractFileByPath(value))
        && this.app.vault.getAbstractFileByPath(preferred) instanceof TFolder) {
        this.settings[key] = preferred;
      }
    }
    const needsActivityMigration = !Array.isArray(saved?.activities) && activityLegacy !== null;
    const needsActivityRemoval = Array.isArray(source.activities)
      && source.activities.some((activity) => activity?.property === "📚" || activity?.property === "🎮" || activity?.property === "📺" || activity?.property === "💻");
    const needsMetadataMigration = !hasMetadataSettings && metadataLegacy !== null;
    const needsDevsAliasSettingRemoval = "devsShowAliases" in source;
    if ((!saved && legacy) || needsActivityMigration || needsActivityRemoval || needsMetadataMigration || needsQuestionTargetMigration || needsDevsAliasSettingRemoval) await this.saveSettings();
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
      new Notice("Open a daily note or media note first.");
      return;
    }
    const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    if (isDailyNote(frontmatter)) {
      this.openActivityModal(file);
      return;
    }
    if (!this.progressTracker.openActiveNote()) new Notice("This note does not support media progress tracking or status reset.");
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

    const folders = this.renderSection(main, "Vault folders");
    navigation.addPage(folders, "Vault folders", "Manage Library, Timeline, Mindsets, Infras, and Organizer folder settings.",
      page => {
        const folderNavigation = new RuleSettingsNavigation(page);
        this.renderVaultFolderSettings(folderNavigation.mainEl, folderNavigation);
      });

    const dashboard = this.renderSection(main, "Dashboard");
    new Setting(dashboard).setName("Dashboard icons")
      .setDesc("Choose and reorder the shortcuts in the main Dashboard header.")
      .addButton(button => button.setButtonText("Manage").onClick(() => {
        new DashboardIconsModal(this.app, this.plugin.settings.dashboardShortcuts,
          icons => this.plugin.setDashboardShortcuts(icons)).open();
      }));

    const scheduler = this.renderSection(main, "Scheduler");
    const speedSetting = new Setting(scheduler).setName("Artwork roll speed")
      .setDesc("Set to 0 to stop artwork movement.");
    speedSetting.addSlider(slider => {
      const showSpeed = () => speedSetting.setDesc(
        `${this.plugin.settings.scheduleArtworkRollSpeed.toFixed(1)}×. Set to 0 to stop artwork movement.`);
      const saveSpeed = async (value: number) => {
        try {
          await this.plugin.setScheduleArtworkRollSpeed(value);
          slider.setValue(this.plugin.settings.scheduleArtworkRollSpeed);
          showSpeed();
        } catch {
          slider.setValue(this.plugin.settings.scheduleArtworkRollSpeed);
          new Notice("Could not save artwork roll speed.");
        }
      };
      slider.setLimits(SCHEDULE_ARTWORK_ROLL_SPEED_MIN, SCHEDULE_ARTWORK_ROLL_SPEED_MAX, SCHEDULE_ARTWORK_ROLL_SPEED_STEP)
        .setValue(this.plugin.settings.scheduleArtworkRollSpeed);
      slider.sliderEl.setAttribute("aria-label", "Artwork roll speed");
      slider.sliderEl.addEventListener("change", () => void saveSpeed(slider.getValue()));
      speedSetting.addExtraButton(button => button.setIcon("rotate-ccw").setTooltip("Reset roll speed")
        .onClick(() => void saveSpeed(DEFAULT_SCHEDULE_ARTWORK_ROLL_SPEED)));
      showSpeed();
    });

    const organizer = this.renderSection(main, "Organizer");
    this.renderOrganizerSettings(organizer);

    const normalization = this.renderSection(main, "Text normalization");
    navigation.addPage(normalization, "Conversion rules", "Manage the character replacement list.",
      page => this.renderTextNormalizationSettings(page));

    const metadata = this.renderSection(main, "Metadata filling");
    this.renderMetadataSettings(metadata, navigation);

    const gameLibrary = this.renderSection(main, "Media Library");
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

  private renderVaultFolderSettings(containerEl: HTMLElement, navigation: RuleSettingsNavigation): void {
    containerEl.createEl("h3", { text: "Library and Scheduler" });
    renderMediaLibraryFolderSettings(containerEl, this.app, this.plugin.settings, () => this.plugin.saveSettings(),
      () => this.plugin.refreshCharactersDashboard());
    containerEl.createEl("h3", { text: "Devs" });
    new Setting(containerEl).setName("Dev note template")
      .setDesc("Used when opening an unresolved link from a Devs note. Leave blank to use Obsidian’s Templates folder.")
      .addText(text => addVaultTemplateSetting(this.app, text, this.plugin.settings.devTemplatePath, async value => {
        this.plugin.settings.devTemplatePath = value;
        await this.plugin.saveSettings();
      }, () => findDevTemplate(this.app, "")));
    new Setting(containerEl).setName("Podcasts folder")
      .setDesc("Root folder for the Podcasts dashboard.")
      .addText(text => addVaultFolderSetting(this.app, text, this.plugin.settings.podcastsFolder, DEFAULT_PODCASTS_FOLDER, async value => {
        this.plugin.settings.podcastsFolder = value.trim() ? normalizePath(value.trim()) : DEFAULT_PODCASTS_FOLDER;
        await this.plugin.saveSettings();
      }));
    containerEl.createEl("h3", { text: "Timeline" });
    this.renderDailyDashboardSettings(containerEl, navigation);
    containerEl.createEl("h3", { text: "Infras" });
    new Setting(containerEl).setName("Infras folder")
      .setDesc("Root folder shown in the Infras dashboard. Manager follows renames and moves in Obsidian.")
      .addText(text => addVaultFolderSetting(this.app, text, this.plugin.settings.infrasFolder, DEFAULT_INFRAS_FOLDER,
        value => this.plugin.setInfrasFolder(value)));
    containerEl.createEl("h3", { text: "Mindsets" });
    const root = this.app.vault.getAbstractFileByPath("🍵 Mindsets");
    if (root instanceof TFolder) {
      const folders = root.children.filter((child): child is TFolder => child instanceof TFolder)
        .map(folder => folder.name).sort((a, b) => a.localeCompare(b));
      const enableFolderToggle = new Map<string, () => void>();
      for (const missing of this.plugin.settings.mindsetsManagedFolders?.filter(folder => !folders.includes(folder)) ?? []) {
        const setting = new Setting(containerEl).setName(missing).setDesc("Mindsets folder missing.");
        setting.addDropdown(dropdown => {
          dropdown.addOption("", "Choose replacement");
          for (const folder of folders) dropdown.addOption(folder, folder);
          dropdown.onChange(async value => {
            if (!value) return;
            const selected = this.plugin.settings.mindsetsManagedFolders ?? [];
            this.plugin.settings.mindsetsManagedFolders = [...new Set(selected.map(folder => folder === missing ? value : folder))];
            await this.plugin.saveSettings();
            refreshMindsetsViews(this.app);
            setting.settingEl.remove();
            enableFolderToggle.get(value)?.();
          });
        });
      }
      for (const folder of folders) {
        new Setting(containerEl).setName(folder).setDesc("Show this folder in Mindsets.")
          .addToggle(toggle => {
            enableFolderToggle.set(folder, () => toggle.setValue(true));
            toggle.setValue(this.plugin.settings.mindsetsManagedFolders?.includes(folder) ?? true).onChange(async enabled => {
              const selected = new Set(this.plugin.settings.mindsetsManagedFolders ?? folders);
              if (enabled) selected.add(folder);
              else selected.delete(folder);
              this.plugin.settings.mindsetsManagedFolders = [...selected];
              await this.plugin.saveSettings();
              refreshMindsetsViews(this.app);
            });
          });
      }
    }
    containerEl.createEl("h3", { text: "Organizer" });
    this.renderRootNoteTargets(containerEl);
    navigation.addPage(containerEl, "Property rules", "Route root-level notes by matching frontmatter references.",
      page => this.renderRelationMappings(page));
    navigation.addPage(containerEl, "Embedded image rules", "Choose destinations for images embedded in notes.",
      page => this.renderImageMappings(page, this.plugin.settings.embeddedImageFolderMappings, "Embedded image rule",
        "Rules are saved in config/organizer-rules.json.", () => this.plugin.saveEmbeddedImageFolderMappings()));
    navigation.addPage(containerEl, "Cover image rules", "Choose destinations for note cover images.",
      page => this.renderImageMappings(page, this.plugin.settings.folderMappings, "Cover image rule",
        "Map a note folder to a destination for its root-level cover images.", () => this.plugin.saveSettings()));
  }

  private renderOrganizerSettings(containerEl: HTMLElement): void {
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
      .setName("Fill Traditional Chinese aliases")
      .setDesc("Prefer Traditional Chinese aliases when available, with Hong Kong titles first.")
      .addToggle(toggle => toggle.setValue(this.plugin.settings.aliasesInTraditionalChinese).onChange(async value => {
        this.plugin.settings.aliasesInTraditionalChinese = value;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName("Ask before choosing among multiple matches")
      .setDesc("Show a result picker whenever a catalog search has more than one match.")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.alwaysAskWhenMultiple).onChange(async (value) => {
        this.plugin.settings.alwaysAskWhenMultiple = value;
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
      .setName("TMDB API key")
      .setDesc("Required for movie metadata. Enter a TMDB v3 API key.")
      .addText(text => {
        text.inputEl.type = "password";
        text.setValue(this.plugin.settings.tmdbApiKey).onChange(async value => {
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
