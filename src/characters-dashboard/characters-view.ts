import { addIcon, App, Component, ItemView, normalizePath, Notice, Plugin, setIcon, TFile, TFolder, WorkspaceLeaf } from "obsidian";
import { addSidebarMore, createSidebarSection, SIDEBAR_FILTER_LIMIT } from "../shared/dashboard-sidebar";
import { labelValues } from "../media-library/library-model";
import { coverUrl } from "../media-library/library-notes";
import { addDashboardRibbonIcon } from "../shared/dashboard-tooltips";
import { compareCharacterRatings } from "./character-rating";

const VIEW_TYPE = "manager-character-dashboard";
const CHARACTER_ICON = "manager-character-bow";
const CHARACTER_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 11.5C7 7 3 5 2.5 8c-.5 3 3.5 5.5 8 5"/><path d="M13.5 11.5C17 7 21 5 21.5 8c.5 3-3.5 5.5-8 5"/><path d="m10 13-2 8 4-3 4 3-2-8"/><path d="M12 10c-1.7 0-3 1.1-3 2.5s1.3 2.5 3 2.5 3-1.1 3-2.5-1.3-2.5-3-2.5Z"/></svg>';
const PAGE_SIZE = 50;
type FilterKey = "series";

interface CharacterLink {
  target: string;
  label: string;
}

interface CharacterNote {
  file: TFile;
  name: string;
  aliases: string[];
  series: string[];
  rating: string[];
  tags: string[];
  links: CharacterLink[];
  searchable: string;
}

interface CharacterDashboardActions {
  getCoverField: () => string;
  getFolder: () => string;
}

function characterLinks(value: unknown): CharacterLink[] {
  return (Array.isArray(value) ? value : [value]).flatMap(item => {
    if (typeof item !== "string") return [];
    const raw = item.trim();
    if (!raw) return [];
    const wiki = raw.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    if (wiki) return [{ target: wiki[1].trim(), label: (wiki[2] || wiki[1].split("/").pop() || "").trim() }];
    const markdown = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return markdown ? [{ target: markdown[2].trim(), label: markdown[1].trim() }] : [];
  });
}

function readCharacter(app: App, file: TFile): CharacterNote {
  const properties = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  const name = labelValues(properties.name)[0] || file.basename;
  const aliases = [...new Set(labelValues(properties.aliases))].filter(alias => alias !== name);
  const series = [...new Set(labelValues(properties.series))];
  const rating = [...new Set((Array.isArray(properties.rating) ? properties.rating : [properties.rating]).flatMap(value =>
    typeof value === "number" && Number.isFinite(value) ? [String(value)] : labelValues(value)))];
  const tags = [...new Set(labelValues(properties.tags))];
  const links = characterLinks(properties.links);
  const searchable = [file.path, name, ...aliases, ...series, ...rating, ...tags, ...links.map(link => link.label)]
    .join(" ").toLocaleLowerCase();
  return { file, name, aliases, series, rating, tags, links, searchable };
}

export class CharactersBoard extends Component {
  private notes: CharacterNote[] = [];
  private search!: HTMLInputElement;
  private categories!: HTMLElement;
  private mobileSeries!: HTMLSelectElement;
  private results!: HTMLElement;
  private list!: HTMLElement;
  private missingFolder = false;
  private readonly state = {
    series: "",
    seriesOpen: true,
    expanded: new Set<FilterKey>(),
    sort: "title" as "title" | "recent" | "rating",
    query: "",
    limit: PAGE_SIZE
  };

  constructor(
    private app: App, private container: HTMLElement, private getCoverField: () => string,
    private getFolder: () => string
  ) {
    super();
  }

  onload(): void {
    this.container.addClass("manager-devs", "manager-media-notes", "manager-character-notes");
    const layout = this.container.createDiv({ cls: "manager-devs-layout" });
    this.categories = layout.createDiv({ cls: "manager-devs-categories" });
    const browser = layout.createDiv({ cls: "manager-devs-browser" });
    const toolbar = browser.createDiv({ cls: "manager-devs-toolbar" });
    const searchField = toolbar.createDiv({ cls: "manager-devs-search-field" });
    setIcon(searchField.createSpan({ cls: "manager-devs-search-icon", attr: { "aria-hidden": "true" } }), "search");
    this.search = searchField.createEl("input", {
      type: "search", cls: "manager-devs-search", placeholder: "Search characters…",
      attr: { "aria-label": "Search characters" }
    });
    this.search.oninput = () => {
      this.state.query = this.search.value;
      clear.hidden = !this.search.value;
      this.resetResults();
    };
    const clear = searchField.createEl("button", {
      cls: "manager-devs-search-clear", attr: { type: "button", "aria-label": "Clear search" }
    });
    clear.hidden = !this.state.query;
    setIcon(clear, "x");
    clear.onclick = () => {
      this.search.value = this.state.query = "";
      clear.hidden = true;
      this.resetResults();
      this.search.focus();
    };
    this.mobileSeries = toolbar.createEl("select", {
      cls: "manager-devs-category-select", attr: { "aria-label": "Filter by series" }
    });
    this.mobileSeries.onchange = () => this.selectGroup("series", this.mobileSeries.value);
    const sort = toolbar.createDiv({
      cls: "manager-today-tabs manager-devs-sort", attr: { role: "group", "aria-label": "Sort characters" }
    });
    for (const [value, label] of [["title", "A–Z"], ["recent", "Recent"], ["rating", "Rating"]] as const) {
      const button = sort.createEl("button", {
        text: label, cls: value === this.state.sort ? "is-active" : "",
        attr: {
          type: "button",
          "aria-pressed": String(value === this.state.sort),
          ...(value === "rating" ? { title: "Highest rating first" } : {})
        }
      });
      button.onclick = () => {
        this.state.sort = value;
        sort.querySelectorAll("button").forEach(option => {
          option.toggleClass("is-active", option === button);
          option.setAttribute("aria-pressed", String(option === button));
        });
        this.resetResults();
      };
    }
    this.results = browser.createDiv({
      cls: "manager-today-section-header manager-devs-results-title", attr: { "aria-live": "polite" }
    });
    this.list = browser.createDiv();
    const inFolder = (path: string) => {
      const root = this.folderPath();
      return !!root && (path === root || path.startsWith(`${root}/`) || root.startsWith(`${path}/`));
    };
    this.registerEvent(this.app.vault.on("create", file => { if (inFolder(file.path)) this.refresh(); }));
    this.registerEvent(this.app.vault.on("delete", file => { if (inFolder(file.path)) this.refresh(); }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (inFolder(file.path) || inFolder(oldPath)) this.refresh();
    }));
    this.registerEvent(this.app.metadataCache.on("changed", file => { if (inFolder(file.path)) this.refresh(); }));
    this.refresh();
  }

  onunload(): void {
    this.container.empty();
  }

  refresh(): void {
    const path = this.folderPath();
    const folder = path ? this.app.vault.getAbstractFileByPath(path) : null;
    if (!(folder instanceof TFolder) || folder.isRoot()) {
      this.missingFolder = true;
      this.notes = [];
    } else {
      this.missingFolder = false;
      this.notes = this.app.vault.getMarkdownFiles()
        .filter(file => file.path.startsWith(`${folder.path}/`))
        .map(file => readCharacter(this.app, file))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
          || a.file.path.localeCompare(b.file.path));
    }
    if (this.state.series && !this.notes.some(note => this.values(note, "series").includes(this.state.series))) this.state.series = "";
    this.renderGroups();
    this.renderResults();
  }

  private folderPath(): string {
    const configured = this.getFolder().trim();
    if (!configured || configured.split(/[\\/]/).includes("..")) return "";
    const path = normalizePath(configured);
    return path === "." || path === "/" ? "" : path;
  }

  private values(note: CharacterNote, key: FilterKey): string[] {
    const values = note[key];
    return values.length ? values : [key === "series" ? "No series" : "Not specified"];
  }

  private selectGroup(key: FilterKey, value: string): void {
    this.state[key] = value;
    this.renderGroups();
    this.resetResults();
  }

  private resetResults(): void {
    this.state.limit = PAGE_SIZE;
    this.renderResults();
  }

  private renderGroups(): void {
    this.categories.empty();
    this.renderFilter("Series", "series", this.mobileSeries, this.state.seriesOpen, value => {
      this.state.seriesOpen = value;
    });
  }

  private renderFilter(
    title: string, key: FilterKey, mobile: HTMLSelectElement, open: boolean, setOpen: (open: boolean) => void
  ): void {
    const section = createSidebarSection(this.categories, title, open, setOpen, this.state[key]);
    const counts = new Map<string, number>();
    for (const note of this.notes) {
      for (const value of this.values(note, key)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const groups = [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b));
    const top = new Set(groups.slice(0, SIDEBAR_FILTER_LIMIT).map(([value]) => value));
    mobile.empty();
    mobile.createEl("option", { value: "", text: `All ${title.toLowerCase()}` });
    for (const [value] of groups) mobile.createEl("option", { value, text: value });
    for (const [value, count] of [["", this.notes.length] as const, ...groups]) {
      if (value && value !== this.state[key] && !this.state.expanded.has(key) && !top.has(value)) continue;
      const label = value || `All ${title.toLowerCase()}`;
      const button = section.createEl("button", {
        cls: "manager-devs-category",
        attr: { type: "button", "aria-pressed": String(value === this.state[key]), "data-character-filter": key }
      });
      setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), value ? "folder-open" : "files");
      button.createSpan({ text: label });
      button.createSpan({ text: String(count) });
      button.onclick = () => {
        this.selectGroup(key, value);
        this.categories.querySelector<HTMLButtonElement>(`[data-character-filter="${key}"][aria-pressed="true"]`)?.focus();
      };
    }
    if (groups.length > SIDEBAR_FILTER_LIMIT) {
      addSidebarMore(section, title.toLowerCase(), this.state.expanded.has(key), () => {
        if (this.state.expanded.has(key)) this.state.expanded.delete(key);
        else this.state.expanded.add(key);
        this.renderGroups();
      });
    }
    mobile.value = this.state[key];
  }

  private renderResults(): void {
    const terms = this.search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const matches = this.notes.filter(note =>
      (!this.state.series || this.values(note, "series").includes(this.state.series))
      && terms.every(term => note.searchable.includes(term)));
    if (this.state.sort === "rating") {
      matches.sort(compareCharacterRatings);
    } else if (this.state.sort === "recent") {
      matches.sort((a, b) => b.file.stat.mtime - a.file.stat.mtime
        || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    }
    this.results.empty();
    this.results.createEl("h2", {
      text: this.state.series || "All characters"
    });
    this.results.createSpan({
      cls: "manager-devs-muted",
      text: `${matches.length} ${matches.length === 1 ? "character" : "characters"}`
    });
    this.list.empty();
    if (!matches.length) {
      this.list.createEl("p", {
        cls: "manager-devs-muted",
        text: this.missingFolder
          ? "Choose an existing Character notes folder in Manager → Vault folders."
          : this.notes.length ? "No notes match these filters." : "No Markdown notes in the configured Characters folder."
      });
      return;
    }
    const list = this.list.createEl("ul", { cls: "manager-media-notes-list" });
    for (const note of matches.slice(0, this.state.limit)) this.renderNote(list, note);
    if (matches.length > this.state.limit) {
      const more = this.list.createEl("button", { text: "Show more characters", attr: { type: "button" } });
      more.onclick = () => {
        const firstNew = this.state.limit;
        this.state.limit += PAGE_SIZE;
        this.renderResults();
        this.list.querySelectorAll<HTMLButtonElement>(".manager-devs-note")[firstNew]?.focus();
      };
    }
  }

  private renderNote(list: HTMLElement, note: CharacterNote): void {
    const row = list.createEl("li", { cls: "manager-character-item" });
    const openNote = () => {
      void this.app.workspace.getLeaf(true).openFile(note.file).catch(() => new Notice("Could not open this character note."));
    };
    const iconButton = row.createEl("button", {
      cls: "manager-character-icon-button",
      attr: { type: "button", "aria-label": `Open ${note.name}` }
    });
    iconButton.onclick = openNote;
    const icon = iconButton.createSpan({ cls: "manager-character-icon", attr: { "aria-hidden": "true" } });
    const properties = this.app.metadataCache.getFileCache(note.file)?.frontmatter ?? {};
    const cover = coverUrl(this.app, note.file, properties[this.getCoverField()]);
    if (cover) {
      icon.addClass("manager-media-note-cover");
      const image = icon.createEl("img", { attr: { alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.src = cover;
      image.onerror = () => {
        icon.empty();
        icon.removeClass("manager-media-note-cover");
        setIcon(icon, "heart");
      };
    } else {
      setIcon(icon, "heart");
    }
    const open = row.createEl("button", {
      cls: "manager-devs-note manager-character-open",
      attr: { type: "button", "aria-label": `Open ${note.name}` }
    });
    const identity = open.createSpan({ cls: "manager-devs-note-identity" });
    const heading = identity.createSpan({ cls: "manager-devs-note-heading" });
    heading.createSpan({ cls: "manager-devs-note-title", text: note.name, attr: { title: note.name } });
    if (note.aliases.length) {
      const aliases = note.aliases.join(" · ");
      heading.createSpan({
        cls: "manager-character-aliases",
        text: aliases,
        attr: { title: aliases }
      });
    }
    open.onclick = openNote;

    if (note.rating.length || note.series.length || note.tags.length || note.links.length) {
      const chips = row.createDiv({ cls: "manager-media-note-metadata manager-character-chips" });
      for (const value of note.rating) {
        const rating = chips.createSpan({
          cls: "manager-media-note-chip is-rating manager-character-rating",
          attr: { title: `Rating: ${value}` }
        });
        setIcon(rating.createSpan({ cls: "manager-character-rating-icon", attr: { "aria-hidden": "true" } }), "heart");
        rating.createSpan({ text: value });
      }
      for (const value of note.series) chips.createSpan({ cls: "manager-devs-category-pill", text: value });
      for (const value of note.tags) chips.createSpan({ cls: "manager-devs-category-pill", text: `#${value}` });
      for (const link of note.links) {
        const button = chips.createEl("button", {
          cls: "manager-devs-category-pill manager-character-link", text: link.label,
          attr: { type: "button", title: `Open ${link.label}` }
        });
        button.onclick = event => {
          event.stopPropagation();
          void this.app.workspace.openLinkText(link.target, note.file.path, true)
            .catch(() => new Notice(`Could not open ${link.label}.`));
        };
      }
    }
  }
}

export function registerCharactersDashboard(plugin: Plugin, actions: CharacterDashboardActions): {
  open: () => Promise<void>;
  refresh: () => void;
} {
  addIcon(CHARACTER_ICON, CHARACTER_ICON_SVG);

  class CharactersView extends ItemView {
    private board?: CharactersBoard;

    getViewType(): string { return VIEW_TYPE; }
    getDisplayText(): string { return "Characters"; }
    getIcon(): string { return CHARACTER_ICON; }

    refresh(): void { this.board?.refresh(); }

    async onOpen(): Promise<void> {
      const page = this.contentEl.createDiv({ cls: "manager-today-page" });
      const header = page.createDiv({ cls: "manager-today-header manager-devs-header" });
      header.createEl("h1", { text: "Characters" });
      this.board = this.addChild(new CharactersBoard(this.app, page.createDiv(), actions.getCoverField, actions.getFolder));
    }

    async onClose(): Promise<void> {
      if (this.board) this.removeChild(this.board);
      this.board = undefined;
      this.contentEl.empty();
    }
  }

  plugin.registerView(VIEW_TYPE, leaf => new CharactersView(leaf));
  const open = async () => {
    const workspace = plugin.app.workspace;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf: WorkspaceLeaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  };
  addDashboardRibbonIcon(plugin, CHARACTER_ICON, "Open Characters dashboard", () => void open());
  plugin.addCommand({ id: "open-characters-dashboard", name: "Open Characters dashboard", callback: open });
  return {
    open,
    refresh: () => {
      for (const leaf of plugin.app.workspace.getLeavesOfType(VIEW_TYPE)) {
        if (leaf.view instanceof CharactersView) leaf.view.refresh();
      }
    }
  };
}
