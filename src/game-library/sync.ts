import { App, ButtonComponent, getFrontMatterInfo, Modal, normalizePath, Notice, parseYaml, Platform, Plugin, SecretComponent, Setting, TFile, TFolder } from "obsidian";
import { desktopRequest } from "./desktop-http";
import { applyPatch, canApplyPatch, Frontmatter, GameNote, isGameNote, localDate, matchGames, SyncMatch } from "./matching";
import { PlayStationProvider } from "./playstation";

export interface GameLibrarySettings {
  psnGameFolder: string;
  movieLibraryFolder: string;
  animeLibraryFolder: string;
  bookLibraryFolder: string;
  psnNpssoSecretId: string;
  psnClientSecretId: string;
}

export const DEFAULT_GAME_LIBRARY_SETTINGS: GameLibrarySettings = {
  psnGameFolder: "Games",
  movieLibraryFolder: "Movies",
  animeLibraryFolder: "Animes",
  bookLibraryFolder: "Books",
  psnNpssoSecretId: "",
  psnClientSecretId: ""
};

export function normalizeGameLibrarySettings(input: Partial<GameLibrarySettings>): GameLibrarySettings {
  const read = (key: keyof GameLibrarySettings, fallback: string) => typeof input[key] === "string" ? input[key]!.trim() : fallback;
  return { movieLibraryFolder: read("movieLibraryFolder", "Movies"), animeLibraryFolder: read("animeLibraryFolder", "Animes"), bookLibraryFolder: read("bookLibraryFolder", "Books"), psnGameFolder: read("psnGameFolder", "Games"), psnNpssoSecretId: read("psnNpssoSecretId", ""), psnClientSecretId: read("psnClientSecretId", "") };
}

function supported(app: App): boolean {
  return Platform.isDesktopApp && !!app.secretStorage && typeof SecretComponent !== "undefined";
}

export function renderGameLibrarySettings(container: HTMLElement, app: App, settings: GameLibrarySettings, save: () => Promise<void>): void {
  new Setting(container).setName("Game notes folder").setDesc("The library panel and PSN sync only consider game notes inside this vault-relative folder.")
    .addText((text) => text.setValue(settings.psnGameFolder).onChange(async (value) => {
      settings.psnGameFolder = value.trim(); await save();
    }));
  for (const [key, name] of [["movieLibraryFolder", "Movie"], ["animeLibraryFolder", "Anime"], ["bookLibraryFolder", "Book"]] as const) {
    new Setting(container).setName(`${name} notes folder`).setDesc("Vault-relative folder, including subfolders. The library also recognizes the conventional emoji-prefixed folder when the default folder is missing.")
      .addText((text) => text.setValue(settings[key]).onChange(async (value) => {
        settings[key] = value.trim(); await save();
      }));
  }
  if (!supported(app)) {
    container.createEl("p", { text: "PlayStation synchronization requires Obsidian desktop 1.11.4 or later. The media library panel remains available on mobile and older versions." });
    return;
  }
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
}

async function readProperties(app: App, file: TFile): Promise<Frontmatter> {
  const info = getFrontMatterInfo(await app.vault.read(file));
  if (!info.exists) return {};
  const parsed: unknown = parseYaml(info.frontmatter);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return parsed as Frontmatter;
}

async function scopedNotes(app: App, rawFolder: string): Promise<GameNote[]> {
  const input = rawFolder.trim();
  const path = normalizePath(input);
  if (!input || path === "/" || path === "." || input.split(/[\\/]/).includes("..")) throw new Error("Configure a specific game notes folder in Media Library settings.");
  const folder = app.vault.getAbstractFileByPath(path);
  if (!(folder instanceof TFolder) || folder.isRoot()) throw new Error("The configured game notes folder does not exist.");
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

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "(empty)";
  return typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
}

class SyncPreview extends Modal {
  private applying = false;
  private selected = new Set<SyncMatch>();

  constructor(app: App, private matches: SyncMatch[], private apply: (matches: SyncMatch[]) => Promise<void>, private onDone: () => void) {
    super(app);
    for (const match of matches) if (match.note && Object.keys(match.patch ?? {}).length) this.selected.add(match);
  }

  onOpen(): void {
    this.modalEl.addClass("manager-psn-sync-modal");
    this.titleEl.setText("PlayStation sync preview");
    const matched = this.matches.filter((match) => match.note).length;
    this.contentEl.createEl("p", { text: `${this.matches.length} played titles · ${matched} matched · ${this.matches.length - matched} unmatched or ambiguous` });
    this.contentEl.createEl("p", { text: "Review the proposed changes below. Only selected existing notes will be updated; no notes will be created or deleted." });
    const list = this.contentEl.createDiv({ cls: "manager-psn-sync-list" });
    let applyButton: ButtonComponent;
    const updateCount = () => { applyButton.setButtonText(`Apply ${this.selected.size} updates`).setDisabled(!this.selected.size || this.applying); };
    for (const match of this.matches) {
      const item = list.createDiv({ cls: "manager-psn-sync-item" });
      const title = item.createDiv({ cls: "manager-psn-sync-title" });
      title.createEl("strong", { text: match.game.title });
      item.createEl("p", { cls: "setting-item-description", text: `${match.game.id} · ${match.game.hours === undefined ? "Playtime unavailable" : `${match.game.hours} h`} · ${match.game.lastPlayed ?? "Last played unavailable"}` });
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
        item.createEl("p", { cls: "setting-item-description", text: match.note ? `${match.note.path}: already up to date` : `${match.reason}. Set the correct note's psn_id to this ID and sync again if needed.` });
      }
    }
    const actions = new Setting(this.contentEl);
    actions.addButton((button) => {
      applyButton = button;
      button.setCta().onClick(async () => {
        if (!this.selected.size || this.applying) return;
        this.applying = true;
        updateCount();
        try { await this.apply([...this.selected]); } catch { new Notice("PlayStation sync could not finish. Reopen the preview to retry."); }
        finally { this.applying = false; this.onDone(); this.close(); }
      });
    });
    actions.addButton((button) => button.setButtonText("Cancel").onClick(() => { if (!this.applying) this.close(); }));
    updateCount();
  }

  onClose(): void { this.contentEl.empty(); if (!this.applying) this.onDone(); }
}

export class GameLibrarySync {
  private busy = false;
  constructor(private app: App, private getSettings: () => GameLibrarySettings) {}

  register(plugin: Plugin): void {
    plugin.addCommand({ id: "game-library-sync-playstation", name: "Game Library: Sync PlayStation games", checkCallback: (checking) => {
      if (!supported(this.app)) return false;
      if (!checking) void this.sync();
      return true;
    } });
  }

  canSync(): boolean { return supported(this.app); }

  async sync(): Promise<void> {
    if (!this.canSync()) { new Notice("PlayStation synchronization is not available on this device."); return; }
    if (this.busy) { new Notice("A PlayStation sync is already in progress."); return; }
    this.busy = true;
    const notice = new Notice("Fetching PlayStation games…", 0);
    let previewOpened = false;
    try {
      const settings = { ...this.getSettings() };
      const npsso = settings.psnNpssoSecretId ? this.app.secretStorage.getSecret(settings.psnNpssoSecretId)?.trim() : undefined;
      const secret = settings.psnClientSecretId ? this.app.secretStorage.getSecret(settings.psnClientSecretId)?.trim() : undefined;
      if (!npsso || !secret) throw new Error("Configure both PlayStation secrets in Media Library settings.");
      const notes = await scopedNotes(this.app, settings.psnGameFolder);
      const provider = new PlayStationProvider(desktopRequest);
      const accessToken = await provider.authenticate(npsso, secret);
      const games = await provider.fetchLibrary(accessToken);
      const matches = matchGames(games, notes, localDate(new Date()));
      notice.hide();
      new SyncPreview(this.app, matches, async (selected) => {
        let applied = 0, skipped = 0, failed = 0;
        // Re-evaluate matching across the folder in case an ID or title changed since preview.
        const fresh = matchGames(games, await scopedNotes(this.app, settings.psnGameFolder), localDate(new Date()));
        const byId = new Map(fresh.map((match) => [match.game.id, match]));
        for (const match of selected) {
          const note = match.note;
          if (!note || !match.patch || byId.get(match.game.id)?.note?.path !== note.path) { skipped++; continue; }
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
        new Notice(`PlayStation sync: ${applied} updated, ${skipped} skipped, ${failed} failed.`, 8000);
      }, () => { this.busy = false; }).open();
      previewOpened = true;
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "PlayStation sync failed.", 8000);
    } finally {
      notice.hide();
      if (!previewOpened) this.busy = false;
    }
  }
}
