import { App, ButtonComponent, getFrontMatterInfo, Modal, normalizePath, Notice, parseYaml, Platform, Plugin, SecretComponent, Setting, stringifyYaml, TFile, TFolder } from "obsidian";
import { desktopRequest, steamRequest } from "./desktop-http";
import { applyPatch, canApplyPatch, Frontmatter, GameNote, gameNoteTitles, GameSyncService, isGameNote, localDate, makeServicePatch, matchServiceGames, normalizeTitle, PsnGame, SyncMatch } from "./matching";
import { gameNoteFilename, gameTemplateProperties } from "./game-note-template";
import { combinedPlaytime, formatHours } from "./library-model";
import { parseNintendoImport } from "./nintendo";
import { PlayStationProvider } from "./playstation";
import { SteamProvider } from "./steam";
import { addVaultFolderSuggest, addVaultTemplateSetting } from "../settings/settings-input-suggest";
import { coverUrl } from "./library-notes";

export interface GameLibrarySettings {
  psnGameFolder: string;
  gameTemplatePath: string;
  movieLibraryFolder: string;
  animeLibraryFolder: string;
  bookLibraryFolder: string;
  characterLibraryFolder: string;
  psnNpssoSecretId: string;
  psnClientSecretId: string;
  steamId: string;
  steamApiKeySecretId: string;
  nintendoNoteLinks: Record<string, string>;
}

export const DEFAULT_GAME_LIBRARY_SETTINGS: GameLibrarySettings = {
  psnGameFolder: "Games",
  gameTemplatePath: "",
  movieLibraryFolder: "Movies",
  animeLibraryFolder: "Animes",
  bookLibraryFolder: "Books",
  characterLibraryFolder: "Characters",
  psnNpssoSecretId: "",
  psnClientSecretId: "",
  steamId: "",
  steamApiKeySecretId: "",
  nintendoNoteLinks: {}
};

export function normalizeGameLibrarySettings(input: Partial<GameLibrarySettings>): GameLibrarySettings {
  const read = (key: keyof GameLibrarySettings, fallback: string) => typeof input[key] === "string" ? input[key]!.trim() : fallback;
  const links = input.nintendoNoteLinks && typeof input.nintendoNoteLinks === "object" && !Array.isArray(input.nintendoNoteLinks)
    ? Object.fromEntries(Object.entries(input.nintendoNoteLinks).filter((entry): entry is [string, string] => typeof entry[1] === "string" && !!entry[1].trim()).map(([id, path]) => [id, path.trim()]))
    : {};
  return { movieLibraryFolder: read("movieLibraryFolder", "Movies"), animeLibraryFolder: read("animeLibraryFolder", "Animes"), bookLibraryFolder: read("bookLibraryFolder", "Books"), characterLibraryFolder: read("characterLibraryFolder", "Characters"), psnGameFolder: read("psnGameFolder", "Games"), gameTemplatePath: read("gameTemplatePath", ""), psnNpssoSecretId: read("psnNpssoSecretId", ""), psnClientSecretId: read("psnClientSecretId", ""), steamId: read("steamId", ""), steamApiKeySecretId: read("steamApiKeySecretId", ""), nintendoNoteLinks: links };
}

function supported(app: App): boolean {
  return Platform.isDesktopApp && !!app.secretStorage && typeof SecretComponent !== "undefined";
}

export function renderGameLibrarySettings(container: HTMLElement): void {
  container.createEl("h3", { text: "Nintendo Switch manual import" });
  container.createEl("p", { cls: "setting-item-description", text: "Use the Media Library: Import Nintendo play history command to preview a JSON export. Nintendo credentials are never requested or stored." });
}

/** Renders credentials separately from normal Media Library settings. */
export function renderGameLibraryCredentialSettings(container: HTMLElement, app: App, settings: GameLibrarySettings, save: () => Promise<void>): void {
  if (!supported(app)) {
    container.createEl("p", { text: "PlayStation and Steam synchronization require Obsidian desktop 1.11.4 or later." });
    return;
  }
  container.createEl("h3", { text: "PlayStation synchronization" });
  container.createEl("p", { text: "Sync played PlayStation titles into existing game notes. This optional integration uses unofficial PSN endpoints." });
  const help = container.createEl("p", { cls: "setting-item-description" });
  help.appendText("Sign in to PlayStation in your browser, then open the ");
  help.createEl("a", { text: "Sony NPSSO endpoint", href: "https://ca.account.sony.com/api/v1/ssocookie" });
  help.appendText(" in the same browser. Save the 64-character token as an Obsidian secret. Treat it like a password.");
  new Setting(container).setName("NPSSO token").setDesc("Select a local Obsidian secret. The actual token is not saved in plugin data or notes.")
    .addComponent((el) => new SecretComponent(app, el).setValue(settings.psnNpssoSecretId).onChange(async (value) => {
      settings.psnNpssoSecretId = value ?? ""; await save();
    }));
  new Setting(container).setName("PSN OAuth client authorization").setDesc("Select a local secret containing the community-documented mobile client secret or its full Basic authorization header. Required for token exchange; no client credential is bundled.")
    .addComponent((el) => new SecretComponent(app, el).setValue(settings.psnClientSecretId).onChange(async (value) => {
      settings.psnClientSecretId = value ?? ""; await save();
    }));
  const reference = container.createEl("p", { cls: "setting-item-description" });
  reference.appendText("OAuth client reference: ");
  reference.createEl("a", { text: "Community PSN client implementation", href: "https://github.com/Tustin/psn-php/blob/master/src/Client.php" });
  reference.appendText(". Use the mobile app's Basic authorization value, not your PSN password. To disconnect, clear your selected secret references or remove the secrets from Obsidian's secret settings.");
  container.createEl("h3", { text: "Steam synchronization" });
  container.createEl("p", { cls: "setting-item-description", text: "Sync owned Steam games and playtime into existing game notes. Steam game details must be visible to your API key." });
  new Setting(container).setName("SteamID64").setDesc("Your 17-digit Steam account ID. This identifier is saved in plugin data.")
    .addText((text) => text.setPlaceholder("7656119…").setValue(settings.steamId).onChange(async (value) => {
      settings.steamId = value.trim(); await save();
    }));
  new Setting(container).setName("Steam Web API key").setDesc("Select a local Obsidian secret containing your Steam Web API key. The key is not saved in plugin data or notes.")
    .addComponent((el) => new SecretComponent(app, el).setValue(settings.steamApiKeySecretId).onChange(async (value) => {
      settings.steamApiKeySecretId = value ?? ""; await save();
    }));
  const steamHelp = container.createEl("p", { cls: "setting-item-description" });
  steamHelp.appendText("Create a key at ");
  steamHelp.createEl("a", { text: "Steam Web API Key", href: "https://steamcommunity.com/dev/apikey" });
  steamHelp.appendText(" and store it in Obsidian SecretStorage. Enter your SteamID64, not a profile name.");
}

/** Renders folder controls separately so their existing saved keys are retained while settings use subpages. */
export function renderMediaLibraryFolderSettings(
  container: HTMLElement, app: App, settings: GameLibrarySettings, save: () => Promise<void>,
  refreshCharacters?: () => void
): void {
  new Setting(container).setName("Game notes folder").setDesc("The library panel and game synchronizations only consider notes inside this vault-relative folder.")
    .addText((text) => {
      const update = async (value: string) => { settings.psnGameFolder = value.trim(); await save(); };
      text.setPlaceholder("Choose a vault folder").setValue(settings.psnGameFolder).onChange(update);
      addVaultFolderSuggest(app, text, value => void update(value));
    });
  new Setting(container).setName("Game note template")
    .setDesc("Vault-relative Markdown template for Create note. Leave blank to find 🎮 Game.md, 📇 Game.md, or Game.md in the Obsidian Templates folder.")
    .addText(text => addVaultTemplateSetting(app, text, settings.gameTemplatePath, async value => {
      settings.gameTemplatePath = value;
      await save();
    }, () => gameTemplate(app, "")));
  for (const [key, name] of [["movieLibraryFolder", "Movie"], ["animeLibraryFolder", "Anime"], ["bookLibraryFolder", "Book"]] as const) {
    new Setting(container).setName(`${name} notes folder`).setDesc("Vault-relative folder, including subfolders. The library also recognizes the conventional emoji-prefixed folder when the default folder is missing.")
      .addText((text) => {
        const update = async (value: string) => { settings[key] = value.trim(); await save(); };
        text.setPlaceholder("Choose a vault folder").setValue(settings[key]).onChange(update);
        addVaultFolderSuggest(app, text, value => void update(value));
      });
  }
  new Setting(container).setName("Character notes folder")
    .setDesc("The Characters dashboard shows Markdown notes in this vault-relative folder and its subfolders.")
    .addText(text => {
      const update = async (value: string) => {
        settings.characterLibraryFolder = value.trim();
        await save();
        refreshCharacters?.();
      };
      text.setPlaceholder("Choose a vault folder").setValue(settings.characterLibraryFolder).onChange(update);
      addVaultFolderSuggest(app, text, value => void update(value));
    });
}

async function readProperties(app: App, file: TFile): Promise<Frontmatter> {
  const info = getFrontMatterInfo(await app.vault.read(file));
  if (!info.exists) return {};
  const parsed: unknown = parseYaml(info.frontmatter);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return parsed as Frontmatter;
}

function gameFolder(app: App, rawFolder: string): TFolder {
  const input = rawFolder.trim();
  const path = normalizePath(input);
  if (!input || path === "/" || path === "." || input.split(/[\\/]/).includes("..")) throw new Error("Configure a specific game notes folder in Media Library settings.");
  const folder = app.vault.getAbstractFileByPath(path);
  if (!(folder instanceof TFolder) || folder.isRoot()) throw new Error("The configured game notes folder does not exist.");
  return folder;
}

async function scopedNotes(app: App, rawFolder: string): Promise<GameNote[]> {
  const folder = gameFolder(app, rawFolder);
  const notes: GameNote[] = [];
  const visit = async (dir: TFolder): Promise<void> => {
    for (const child of dir.children) {
      if (child instanceof TFolder) await visit(child);
      else if (child instanceof TFile && child.extension === "md") {
        const properties = await readProperties(app, child);
        if (isGameNote(properties)) notes.push({ path: child.path, title: child.basename, properties });
      }
    }
  };
  await visit(folder);
  return notes;
}

async function gameTemplate(app: App, configuredPath: string): Promise<TFile> {
  if (configuredPath) {
    const file = app.vault.getAbstractFileByPath(normalizePath(configuredPath));
    if (file instanceof TFile && file.extension === "md") return file;
  } else {
    const configPath = normalizePath(`${app.vault.configDir}/templates.json`);
    if (await app.vault.adapter.exists(configPath)) {
      const { folder } = JSON.parse(await app.vault.adapter.read(configPath));
      if (typeof folder === "string") {
        for (const name of ["🎮 Game.md", "📇 Game.md", "Game.md"]) {
          const file = app.vault.getAbstractFileByPath(normalizePath(folder ? `${folder}/${name}` : name));
          if (file instanceof TFile) return file;
        }
      }
    }
  }
  throw new Error("Game template not found. Set Game note template under Manager → Vault folders.");
}

function hasGameTitle(game: PsnGame, notes: GameNote[]): boolean {
  const names = new Set([game.title, ...game.aliases].map(normalizeTitle).filter(Boolean));
  return notes.some(note => gameNoteTitles(note).some(name => names.has(name)));
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "(empty)";
  return typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
}

class SyncPreview extends Modal {
  private applying = false;
  private completed = false;
  private closed = false;
  private selected = new Set<SyncMatch>();

  constructor(
    app: App, private sourceLabel: string, private service: GameSyncService, private idProperty: string, private matches: SyncMatch[], private notes: GameNote[],
    private onNintendoLink: (game: PsnGame, note: GameNote) => Promise<void>, private getCoverField: () => string,
    private apply: (matches: SyncMatch[]) => Promise<void>, private onDone: () => void,
    private canCreate: (match: SyncMatch) => boolean, private createNote: (game: PsnGame) => Promise<void>
  ) {
    super(app);
    for (const match of matches) if (match.note && Object.keys(match.patch ?? {}).length) this.selected.add(match);
  }

  onOpen(): void {
    this.contentEl.empty();
    this.modalEl.addClass("manager-psn-sync-modal");
    this.titleEl.setText(`${this.sourceLabel} sync preview`);
    const matched = this.matches.filter((match) => match.note).length;
    this.contentEl.createEl("p", { text: `${this.matches.length} played titles · ${matched} matched · ${this.matches.length - matched} unmatched or ambiguous` });
    this.contentEl.createEl("p", { text: this.idProperty === "nintendo_id"
      ? "Review the proposed updates. Link unmatched titles to an existing note, or create a note for a game you have not added yet."
      : "Review the proposed updates below. Use Create note to add a game from your template." });
    const list = this.contentEl.createDiv({ cls: "manager-psn-sync-list" });
    const hasCopyId = this.idProperty !== "nintendo_id";
    const idLabel = this.idProperty === "steam_id" ? "Steam App ID" : this.idProperty === "nintendo_id" ? "Nintendo game ID" : "PlayStation title ID";
    if (hasCopyId) list.addClass("manager-psn-sync-selectable");
    let applyButton: ButtonComponent;
    const updateCount = () => { applyButton.setButtonText(`Apply ${this.selected.size} updates`).setDisabled(!this.selected.size || this.applying); };
    for (const match of this.matches) {
      const row = list.createDiv({ cls: "manager-psn-sync-item" });
      if (match.game.coverUrl) {
        const cover = row.createEl("img", { cls: "manager-psn-sync-cover", attr: {
          src: match.game.coverUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer"
        } });
        cover.onerror = () => {
          const fallback = match.game.fallbackCoverUrl;
          if (fallback && cover.src !== fallback) cover.src = fallback;
          else cover.remove();
        };
      }
      const item = row.createDiv({ cls: "manager-psn-sync-details" });
      const title = item.createDiv({ cls: "manager-psn-sync-title" });
      title.createEl("strong", { text: match.game.title });
      const details = item.createEl("p", { cls: "setting-item-description" });
      details.createSpan({ text: `${match.game.id} · ${match.game.hours === undefined ? "Playtime unavailable" : `${this.sourceLabel}: ${formatHours(match.game.hours)}`} · ${match.game.lastPlayed ?? "Last played unavailable"}` });
      if (hasCopyId) {
        const copy = details.createEl("button", { cls: "manager-psn-sync-copy", text: "Copy ID", attr: { "aria-label": `Copy ${idLabel} for ${match.game.title}` } });
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(match.game.id);
            new Notice(`${idLabel} copied.`);
          } catch {
            new Notice("Could not copy the ID. Select the ID to copy it manually.");
          }
        };
      }
      if (match.note) {
        const total = combinedPlaytime({ ...match.note.properties, ...match.patch }, "game");
        if (total !== undefined) details.createSpan({ text: ` · Total across platforms: ${formatHours(total)}` });
      }
      if (this.canCreate(match)) {
        const create = item.createEl("button", { text: "Create note" });
        create.setAttribute("aria-label", `Create note for ${match.game.title}`);
        create.onclick = async () => {
          if (this.applying) return;
          this.applying = true;
          updateCount();
          create.disabled = true;
          try {
            await this.createNote(match.game);
            create.setText("Note created");
          } catch (error) {
            create.disabled = false;
            new Notice(error instanceof Error ? error.message : "Could not create the game note.");
          } finally {
            this.applying = false;
            if (this.closed) this.finish();
            else updateCount();
          }
        };
      }
      if (this.idProperty === "nintendo_id" && !match.note && match.reason === "No matching note" && this.notes.length) {
        const link = item.createDiv({ cls: "manager-nintendo-link-note" });
        const search = link.createEl("input", { attr: { type: "search", placeholder: "Search game notes", "aria-label": `Search game notes for ${match.game.title}` } });
        const results = link.createDiv({ cls: "manager-nintendo-note-results" });
        const renderResults = () => {
          results.empty();
          const query = search.value.trim().toLocaleLowerCase();
          const filtered = this.notes.filter(note => `${note.title} ${note.path}`.toLocaleLowerCase().includes(query)).slice(0, 12);
          if (!filtered.length) {
            results.createEl("span", { cls: "setting-item-description", text: "No matching game notes." });
            return;
          }
          for (const note of filtered) {
            const result = results.createEl("button", { cls: "manager-nintendo-note-result", attr: { type: "button" } });
            const file = this.app.vault.getAbstractFileByPath(note.path);
            const cover = file instanceof TFile ? coverUrl(this.app, file, note.properties[this.getCoverField()]) : null;
            if (cover) result.createEl("img", { cls: "manager-nintendo-note-cover", attr: { src: cover, alt: "", loading: "lazy" } });
            const labels = result.createDiv({ cls: "manager-nintendo-note-labels" });
            labels.createEl("strong", { text: note.title });
            labels.createEl("span", { text: note.path });
            result.addEventListener("click", () => {
              void this.onNintendoLink(match.game, note).then(() => {
                match.note = note;
                match.patch = makeServicePatch(this.service, match.game, note.properties, localDate(new Date()));
                match.reason = "Linked note";
                match.manual = true;
                if (Object.keys(match.patch).length) this.selected.add(match);
                this.onOpen();
              }).catch(error => new Notice(error instanceof Error ? error.message : "Could not remember this game-note link."));
            });
          }
        };
        search.addEventListener("input", renderResults);
        renderResults();
      }
      if (match.note && Object.keys(match.patch ?? {}).length) {
        const label = title.createEl("label");
        const checkbox = label.createEl("input", { type: "checkbox" });
        checkbox.checked = true;
        checkbox.setAttribute("aria-label", `Update ${match.note.path}`);
        label.appendText(" Update");
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) this.selected.add(match); else this.selected.delete(match);
          updateCount();
        });
        item.createEl("p", { text: `${match.note.path} (${match.reason})` });
        const changes = item.createEl("ul");
        for (const [key, value] of Object.entries(match.patch!)) changes.createEl("li", { text: `${key}: ${displayValue(match.note.properties[key])} → ${displayValue(value)}` });
      } else {
        item.createEl("p", { cls: "setting-item-description", text: match.note ? `${match.note.path}: already up to date` : match.reason });
      }
    }
    const actions = new Setting(this.contentEl);
    actions.addButton((button) => {
      applyButton = button;
      button.setCta().onClick(async () => {
        if (!this.selected.size || this.applying) return;
        this.applying = true;
        updateCount();
        try { await this.apply([...this.selected]); } catch { new Notice(`${this.sourceLabel} sync could not finish. Reopen the preview to retry.`); }
        finally { this.applying = false; if (this.closed) this.finish(); else this.close(); }
      });
    });
    actions.addButton((button) => button.setButtonText("Cancel").onClick(() => { if (!this.applying) this.close(); }));
    updateCount();
  }

  onClose(): void {
    this.closed = true;
    this.contentEl.empty();
    if (!this.applying) this.finish();
  }

  private finish(): void {
    if (!this.completed) { this.completed = true; this.onDone(); }
  }
}

class NintendoImportModal extends Modal {
  constructor(app: App, private importGames: (games: PsnGame[]) => void) { super(app); }

  onOpen(): void {
    this.titleEl.setText("Import Nintendo play history");
    this.contentEl.createEl("p", { text: "Choose a Nintendo play-history JSON file. Nothing is sent to Nintendo; you will review matched note changes before applying them." });
    const input = this.contentEl.createEl("input", { attr: { type: "file", accept: ".json,application/json", "aria-label": "Nintendo play-history JSON file" } });
    const actions = new Setting(this.contentEl);
    actions.addButton(button => button.setButtonText("Preview import").setCta().onClick(async () => {
      try {
        const file = input.files?.[0];
        if (!file) throw new Error("Choose a Nintendo play-history JSON file first.");
        this.importGames(parseNintendoImport(await file.text()));
        this.close();
      } catch (error) {
        new Notice(error instanceof Error ? error.message : "Nintendo import could not be read.");
      }
    }));
    actions.addButton(button => button.setButtonText("Cancel").onClick(() => this.close()));
  }

  onClose(): void { this.contentEl.empty(); }
}

export class GameLibrarySync {
  private busy = false;
  constructor(private app: App, private getSettings: () => GameLibrarySettings, private saveSettings: () => Promise<void>, private getCoverField: () => string) {}

  register(plugin: Plugin): void {
    plugin.addCommand({ id: "game-library-sync-playstation", name: "Game Library: Sync PlayStation games", checkCallback: (checking) => {
      if (!supported(this.app)) return false;
      if (!checking) void this.syncPlayStation();
      return true;
    } });
    plugin.addCommand({ id: "game-library-sync-steam", name: "Media Library: Sync Steam games", checkCallback: (checking) => {
      if (!supported(this.app)) return false;
      if (!checking) void this.syncSteam();
      return true;
    } });
    plugin.addCommand({ id: "game-library-import-nintendo", name: "Media Library: Import Nintendo play history", callback: () => {
      this.importNintendo();
    } });
  }

  canSync(): boolean { return supported(this.app); }

  async sync(): Promise<void> { await this.syncPlayStation(); }

  async syncPlayStation(): Promise<void> {
    await this.runRemoteSync("psn", "PlayStation", async (settings) => {
      const npsso = settings.psnNpssoSecretId ? this.app.secretStorage.getSecret(settings.psnNpssoSecretId)?.trim() : undefined;
      const secret = settings.psnClientSecretId ? this.app.secretStorage.getSecret(settings.psnClientSecretId)?.trim() : undefined;
      if (!npsso || !secret) throw new Error("Configure both PlayStation secrets in Media Library settings.");
      const provider = new PlayStationProvider(desktopRequest);
      return provider.fetchLibrary(await provider.authenticate(npsso, secret));
    });
  }

  async syncSteam(): Promise<void> {
    await this.runRemoteSync("steam", "Steam", async (settings) => {
      const apiKey = settings.steamApiKeySecretId ? this.app.secretStorage.getSecret(settings.steamApiKeySecretId)?.trim() : undefined;
      if (!apiKey) throw new Error("Configure a Steam Web API key in Media Library settings.");
      return new SteamProvider(steamRequest).fetchLibrary(apiKey, settings.steamId);
    });
  }

  importNintendo(): void {
    new NintendoImportModal(this.app, games => { void this.previewNintendo(games); }).open();
  }

  private async runRemoteSync(
    service: Exclude<GameSyncService, "nintendo">, label: string, load: (settings: GameLibrarySettings) => Promise<PsnGame[]>
  ): Promise<void> {
    if (!supported(this.app)) { new Notice(`${label} synchronization is not available on this device.`); return; }
    if (this.busy) { new Notice("A game-library sync is already in progress."); return; }
    this.busy = true;
    const notice = new Notice(`Fetching ${label} games…`, 0);
    let previewOpened = false;
    try {
      const settings = { ...this.getSettings() };
      const games = await load(settings);
      const notes = await scopedNotes(this.app, settings.psnGameFolder);
      notice.hide();
      this.openPreview(service, label, games, notes, settings);
      previewOpened = true;
    } catch (error) {
      new Notice(error instanceof Error ? error.message : `${label} sync failed.`, 8000);
    } finally {
      notice.hide();
      if (!previewOpened) this.busy = false;
    }
  }

  private async previewNintendo(games: PsnGame[]): Promise<void> {
    if (this.busy) { new Notice("A game-library sync is already in progress."); return; }
    this.busy = true;
    let previewOpened = false;
    try {
      const settings = { ...this.getSettings() };
      this.openPreview("nintendo", "Nintendo", games, await scopedNotes(this.app, settings.psnGameFolder), settings);
      previewOpened = true;
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "Nintendo import failed.", 8000);
    } finally {
      if (!previewOpened) this.busy = false;
    }
  }

  private openPreview(service: GameSyncService, label: string, games: PsnGame[], notes: GameNote[], settings: GameLibrarySettings): void {
    const ids: Record<GameSyncService, string> = { psn: "psn_id", steam: "steam_id", nintendo: "nintendo_id" };
    const matches = matchServiceGames(service, games, notes, localDate(new Date()));
    if (service === "nintendo") {
      const noteByPath = new Map(notes.map(note => [note.path, note]));
      for (const match of matches) {
        const path = settings.nintendoNoteLinks[match.game.id];
        const note = path ? noteByPath.get(path) : undefined;
        if (!note || match.note) continue;
        match.note = note;
        match.patch = makeServicePatch(service, match.game, note.properties, localDate(new Date()));
        match.reason = "Remembered link";
        match.manual = true;
      }
    }
    new SyncPreview(
      this.app, label, service, ids[service], matches, notes,
      async (game, note) => {
        settings.nintendoNoteLinks[game.id] = note.path;
        Object.assign(this.getSettings(), { nintendoNoteLinks: settings.nintendoNoteLinks });
        await this.saveSettings();
      }, this.getCoverField,
      selected => this.applyMatches(service, label, games, settings, selected),
      () => { this.busy = false; },
      match => match.reason === "No matching note" && !hasGameTitle(match.game, notes),
      game => this.createNote(service, game, settings)
    ).open();
  }

  private async createNote(service: GameSyncService, game: PsnGame, settings: GameLibrarySettings): Promise<void> {
    const template = await gameTemplate(this.app, this.getSettings().gameTemplatePath);
    const content = await this.app.vault.read(template);
    const info = getFrontMatterInfo(content);
    const properties = gameTemplateProperties(info.exists ? parseYaml(info.frontmatter) : null, game.title);
    const yaml = stringifyYaml(properties).trimEnd();
    const notes = await scopedNotes(this.app, settings.psnGameFolder);
    const [match] = matchServiceGames(service, [game], notes, localDate(new Date()));
    if (match.reason !== "No matching note" || hasGameTitle(game, notes)) {
      throw new Error("A matching game note already exists. Reopen the sync preview to review it.");
    }
    const folder = gameFolder(this.app, settings.psnGameFolder);
    const path = `${folder.path}/${gameNoteFilename(game.title)}`;
    if (this.app.vault.getAbstractFileByPath(path)) throw new Error("A note with this filename already exists in the Games folder.");
    await this.app.vault.create(path, `---\n${yaml}\n---\n${content.slice(info.contentStart)}`);
    new Notice(`Created ${game.title}.`);
  }

  private async applyMatches(
    service: GameSyncService, label: string, games: PsnGame[], settings: GameLibrarySettings, selected: SyncMatch[]
  ): Promise<void> {
    let applied = 0, skipped = 0, failed = 0;
    const currentNotes = await scopedNotes(this.app, settings.psnGameFolder);
    const fresh = matchServiceGames(service, games, currentNotes, localDate(new Date()));
    const byId = new Map(fresh.map((match) => [match.game.id.toUpperCase(), match]));
    for (const match of selected) {
      const note = match.note;
      if (!note || !match.patch || (match.manual
        ? !currentNotes.some(current => current.path === note.path)
        : byId.get(match.game.id.toUpperCase())?.note?.path !== note.path)) { skipped++; continue; }
      const file = this.app.vault.getAbstractFileByPath(note.path);
      if (!(file instanceof TFile)) { skipped++; continue; }
      try {
        await this.app.fileManager.processFrontMatter(file, (properties: Frontmatter) => {
          if (!canApplyPatch(note.properties, properties)) throw new Error("Note changed since preview.");
          applyPatch(properties, match.patch!);
        });
        applied++;
      } catch { failed++; }
    }
    new Notice(`${label} sync: ${applied} updated, ${skipped} skipped, ${failed} failed.`, 8000);
  }
}
