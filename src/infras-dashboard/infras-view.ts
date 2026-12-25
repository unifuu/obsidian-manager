import { ItemView, Notice, Plugin, setIcon, TAbstractFile, TFile, TFolder } from "obsidian";
import { addDashboardRibbonIcon } from "../shared/dashboard-tooltips";

export const DEFAULT_INFRAS_FOLDER = "☁️ Infras";
const VIEW_TYPE = "manager-infras";

function within(path: string, root: string): boolean {
  return path === root || path.startsWith(root + "/");
}

const PREVIEW_LIMIT = 5;
const PAGE_SIZE = 50;

function folderKind(folder: TFolder): string {
  return folder.name.toLocaleLowerCase().replace(/^[^a-z]+/, "");
}

function descendants(folder: TFolder): TAbstractFile[] {
  const files: TAbstractFile[] = [];
  const pending = [...folder.children];
  while (pending.length) {
    const file = pending.pop();
    if (!file) continue;
    files.push(file);
    if (file instanceof TFolder) pending.push(...file.children);
  }
  return files;
}

function orderEntries(a: TAbstractFile, b: TAbstractFile): number {
  return Number(b instanceof TFolder) - Number(a instanceof TFolder)
    || a.name.localeCompare(b.name, undefined, { numeric: true }) || a.path.localeCompare(b.path);
}

interface InfrasSettings {
  getFolder: () => string;
  saveRenamedFolder: (folder: string) => Promise<void>;
  getPins: () => readonly string[];
  savePins: (paths: string[]) => Promise<void>;
}

export function registerInfrasView(
  plugin: Plugin, settings: InfrasSettings
): { open: () => Promise<void>; refresh: () => void } {
  const { getFolder, saveRenamedFolder, getPins, savePins } = settings;
  class InfrasView extends ItemView {
    private folder?: TFolder;
    private search!: HTMLInputElement;
    private browser?: HTMLElement;
    private limit = PAGE_SIZE;

    getViewType(): string { return VIEW_TYPE; }
    getDisplayText(): string { return "Infras"; }
    getIcon(): string { return "cloud"; }

    async onOpen(): Promise<void> {
      const page = this.contentEl.createDiv({ cls: "manager-today-page manager-infras" });
      const header = page.createDiv({ cls: "manager-today-header manager-infras-header" });
      const title = header.createDiv({ cls: "manager-infras-title" });
      title.createEl("h1", { text: "Infras" });
      const search = header.createDiv({ cls: "manager-infras-search" });
      setIcon(search.createSpan({ attr: { "aria-hidden": "true" } }), "search");
      this.search = search.createEl("input", {
        type: "search", placeholder: "Search this folder…", attr: { "aria-label": "Search Infras folder" }
      });
      this.search.oninput = () => { this.limit = PAGE_SIZE; this.render(); };
      this.browser = page.createDiv();
      this.render();
    }

    async onClose(): Promise<void> { this.browser = undefined; this.contentEl.empty(); }

    render(): void {
      if (!this.browser) return;
      const root = this.app.vault.getAbstractFileByPath(getFolder());
      this.browser.empty();
      if (!(root instanceof TFolder) || root.isRoot()) {
        this.folder = undefined;
        this.search.disabled = true;
        this.browser.createEl("p", { text: "Choose an existing Infras folder in Manager → Vault folders." });
        return;
      }
      this.search.disabled = false;
      const folder = this.folder && within(this.folder.path, root.path)
        && this.app.vault.getAbstractFileByPath(this.folder.path) === this.folder ? this.folder : root;
      this.folder = folder;

      const sections = root.children.filter((file): file is TFolder => file instanceof TFolder).sort(orderEntries);
      const tabs = this.browser.createDiv({ cls: "manager-infras-tabs", attr: { role: "group", "aria-label": "Infras sections" } });
      for (const section of [root, ...sections]) {
        const selected = section === root ? folder === root : within(folder.path, section.path);
        const button = tabs.createEl("button", {
          attr: { type: "button", "aria-pressed": String(selected) }
        });
        button.createSpan({ text: section === root ? "Overview" : section.name });
        button.onclick = () => this.selectFolder(section);
      }

      this.search.placeholder = folder === root ? "Search Infras…" : `Search ${folder.name}…`;
      if (folder !== root) this.renderBreadcrumbs(root, folder);
      const query = this.search.value.trim().toLocaleLowerCase();
      if (query) {
        const matches = descendants(folder).filter(file =>
          file.path.slice(folder.path.length + 1).toLocaleLowerCase().includes(query)).sort(orderEntries);
        this.renderList(this.browser, matches, folder, "Search results", "No matching files or folders.");
      } else if (folder === root) {
        this.renderOverview(root, sections);
      } else {
        this.renderList(this.browser, [...folder.children].sort(orderEntries), folder, folder.name, "This folder is empty.");
      }
    }

    private renderBreadcrumbs(root: TFolder, folder: TFolder): void {
      const breadcrumbs: TFolder[] = [];
      for (let part: TFolder | null = folder; part && part !== root; part = part.parent) breadcrumbs.unshift(part);
      if (breadcrumbs.length < 2 || !this.browser) return;
      const nav = this.browser.createEl("nav", { cls: "manager-infras-breadcrumbs", attr: { "aria-label": "Folder path" } });
      for (const part of breadcrumbs) {
        if (part !== breadcrumbs[0]) setIcon(nav.createSpan({ attr: { "aria-hidden": "true" } }), "chevron-right");
        if (part === folder) nav.createSpan({ text: part.name, attr: { "aria-current": "location" } });
        else nav.createEl("button", { text: part.name, attr: { type: "button" } }).onclick = () => this.selectFolder(part);
      }
    }

    private renderOverview(root: TFolder, sections: TFolder[]): void {
      if (!this.browser) return;
      const pins = getPins().filter(path => within(path, root.path))
        .map(path => this.app.vault.getAbstractFileByPath(path)).filter((file): file is TFile => file instanceof TFile);
      this.renderList(this.browser, pins, root, "Pinned", "Use the star beside a file to pin it here.");
      const previews = sections.filter(folder => ["bases", "templates"].includes(folderKind(folder)));
      if (previews.length) {
        const grid = this.browser.createDiv({ cls: "manager-infras-overview" });
        for (const section of previews) {
          const files = descendants(section).filter(file => file instanceof TFile).sort(orderEntries);
          this.renderList(grid, files, section, section.name, "This folder is empty.", PREVIEW_LIMIT, () => this.selectFolder(section));
        }
      }
      const rootFiles = root.children.filter(file => file instanceof TFile).sort(orderEntries);
      if (rootFiles.length) this.renderList(this.browser, rootFiles, root, "Files in Infras", "");
    }

    private renderList(
      container: HTMLElement, files: TAbstractFile[], folder: TFolder, label: string,
      empty: string, limit = this.limit, openFolder?: () => void
    ): void {
      const section = container.createEl("section", { cls: "manager-infras-section" });
      const heading = section.createDiv({ cls: "manager-infras-section-heading" });
      heading.createEl("h2", { text: label });
      if (openFolder) {
        const all = heading.createEl("button", { text: "Open folder", attr: { type: "button", "aria-label": `Open ${label} folder` } });
        all.onclick = openFolder;
      }
      if (!files.length) {
        section.createEl("p", { cls: "manager-infras-empty", text: empty });
        return;
      }
      const list = section.createEl("ul", { cls: "manager-infras-list" });
      for (const file of files.slice(0, limit)) this.renderEntry(list, file, folder);
      if (!openFolder && files.length > limit) {
        const more = section.createEl("button", { text: "Show more files", attr: { type: "button" } });
        more.onclick = () => {
          this.limit += PAGE_SIZE;
          this.render();
          this.browser?.querySelectorAll<HTMLButtonElement>(".manager-infras-entry")[limit]?.focus();
        };
      }
    }

    private renderEntry(list: HTMLElement, file: TAbstractFile, folder: TFolder): void {
      const item = list.createEl("li");
      const button = item.createEl("button", { cls: "manager-infras-entry", attr: { type: "button" } });
      const text = button.createSpan({ cls: "manager-infras-entry-text" });
      text.createSpan({ cls: "manager-infras-entry-name", text: file instanceof TFile && ["base", "md"].includes(file.extension) ? file.basename : file.name });
      if (file.parent && file.parent !== folder) {
        text.createSpan({ cls: "manager-infras-entry-detail", text: file.parent.path.slice(folder.path.length + 1) });
      }
      if (file instanceof TFolder) {
        setIcon(button.createSpan({ cls: "manager-infras-chevron", attr: { "aria-hidden": "true" } }), "chevron-right");
        button.onclick = () => this.selectFolder(file);
      } else if (file instanceof TFile) {
        button.onclick = () => void this.app.workspace.getLeaf(true).openFile(file).catch(() => new Notice("Could not open this Infras file."));
        const pinned = getPins().includes(file.path);
        const pin = item.createEl("button", {
          cls: "manager-infras-pin", attr: { type: "button", "data-infras-pin": file.path,
            "aria-label": `Pin ${file.name}`, "aria-pressed": String(pinned), title: pinned ? "Unpin file" : "Pin file" }
        });
        setIcon(pin, "star");
        pin.onclick = () => {
          const paths = new Set(getPins());
          if (paths.has(file.path)) paths.delete(file.path);
          else paths.add(file.path);
          void savePins([...paths]).catch(() => new Notice("Could not save Infras pins."));
          refresh();
          this.browser?.querySelector<HTMLButtonElement>(`[data-infras-pin="${CSS.escape(file.path)}"]`)?.focus();
        };
      }
    }

    private selectFolder(folder: TFolder): void {
      this.folder = folder;
      this.search.value = "";
      this.limit = PAGE_SIZE;
      this.render();
      this.browser?.querySelector<HTMLButtonElement>('.manager-infras-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }

  plugin.registerView(VIEW_TYPE, leaf => new InfrasView(leaf));
  const { vault, workspace } = plugin.app;
  const refresh = () => {
    for (const leaf of workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof InfrasView) leaf.view.render();
    }
  };
  plugin.registerEvent(vault.on("rename", (file, oldPath) => {
    const root = getFolder();
    const pins = getPins();
    if (pins.some(path => file instanceof TFolder ? within(path, oldPath) : path === oldPath)) {
      const renamed = pins.map(path => (file instanceof TFolder ? within(path, oldPath) : path === oldPath)
        ? file.path + path.slice(oldPath.length) : path);
      void savePins([...new Set(renamed)]).catch(() => new Notice("Could not update Infras pins after the rename."));
    }
    if (file instanceof TFolder && within(root, oldPath)) {
      void saveRenamedFolder(file.path + root.slice(oldPath.length))
        .catch(() => new Notice("Could not save the renamed Infras folder. Check Manager → Vault folders."));
      refresh();
    } else if (within(file.path, root) || within(oldPath, root)) {
      refresh();
    }
  }));
  const refreshPath = (file: TAbstractFile) => {
    const root = getFolder();
    if (within(file.path, root) || within(root, file.path)) refresh();
  };
  plugin.registerEvent(vault.on("create", refreshPath));
  plugin.registerEvent(vault.on("delete", refreshPath));
  const open = async () => {
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
    refresh();
  };
  addDashboardRibbonIcon(plugin, "cloud", "Open infras", () => void open());
  plugin.addCommand({ id: "open-infras", name: "Open Infras", callback: open });
  return { open, refresh };
}
