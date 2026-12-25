import { Component, getFrontMatterInfo, ItemView, MarkdownRenderer, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { isDailyNote } from "./activity";
import { compareJournalNames, journalTitle } from "./journal-date";
import { addDashboardRibbonIcon, disableDashboardTooltips } from "../shared/dashboard-tooltips";

const VIEW_TYPE = "manager-journals";
const PAGE_SIZE = 10;

class JournalsView extends ItemView {
  private renderScope: Component | null = null;
  private observer: IntersectionObserver | null = null;
  private generation = 0;

  constructor(leaf: WorkspaceLeaf) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Journals"; }
  getIcon(): string { return "calendar-days"; }

  async onOpen(): Promise<void> {
    this.register(disableDashboardTooltips(this.contentEl));
    this.refresh();
  }

  async onClose(): Promise<void> { this.clearFeed(); }

  private clearFeed(): void {
    this.generation++;
    this.observer?.disconnect();
    this.observer = null;
    if (this.renderScope) this.removeChild(this.renderScope);
    this.renderScope = null;
  }

  private refresh(): void {
    this.clearFeed();
    const generation = this.generation;
    const scope = this.addChild(new Component());
    this.renderScope = scope;
    const root = this.contentEl;
    root.empty();
    root.addClass("manager-journals-view");
    const toolbar = root.createDiv({ cls: "manager-journals-toolbar" });
    toolbar.createEl("h2", { text: "Journals" });
    const refresh = toolbar.createEl("button", { attr: { "aria-label": "Refresh journals", title: "Refresh journals" } });
    setIcon(refresh, "refresh-cw");
    refresh.onclick = () => this.refresh();
    const scroll = root.createDiv({ cls: "manager-journals-scroll" });
    const feed = scroll.createDiv({ cls: "manager-journals-feed" });
    const files = this.app.vault.getMarkdownFiles()
      .filter(file => isDailyNote(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}))
      .sort((a, b) => compareJournalNames(a.basename, b.basename) || a.path.localeCompare(b.path));
    if (!files.length) {
      feed.createEl("p", { text: "No daily notes found with type: [[🗓️]]." });
      return;
    }
    const list = feed.createDiv();
    const more = feed.createEl("button", { cls: "manager-journals-more", text: "Load older notes" });
    let index = 0;
    let loading = false;
    const load = async (): Promise<void> => {
      if (loading || generation !== this.generation || index >= files.length) return;
      loading = true;
      more.disabled = true;
      more.setText("Loading journals…");
      const end = Math.min(index + PAGE_SIZE, files.length);
      while (index < end && generation === this.generation) {
        const file = files[index++];
        const entry = list.createEl("article", { cls: "manager-journals-entry" });
        const heading = entry.createEl("h1");
        const title = heading.createEl("button", { cls: "manager-journals-title", text: journalTitle(file.basename), attr: { title: "Open " + file.basename } });
        title.onclick = () => void this.app.workspace.getLeaf(true).openFile(file);
        const body = entry.createDiv({ cls: "markdown-rendered manager-journals-body" });
        try {
          const source = await this.app.vault.cachedRead(file);
          if (generation !== this.generation) return;
          await MarkdownRenderer.render(this.app, source.slice(getFrontMatterInfo(source).contentStart), body, file.path, scope);
          if (generation !== this.generation) return;
          body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(input => { input.disabled = true; });
        } catch {
          if (generation === this.generation) body.setText("Could not render this note.");
        }
        body.addEventListener("click", event => {
          const link = (event.target instanceof Element ? event.target : null)?.closest<HTMLAnchorElement>("a.internal-link");
          const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
          if (!path) return;
          event.preventDefault();
          event.stopPropagation();
          void this.app.workspace.openLinkText(path, file.path, true);
        });
      }
      if (generation !== this.generation) return;
      loading = false;
      more.disabled = false;
      more.setText("Load older notes");
      if (index >= files.length) {
        this.observer?.disconnect();
        more.remove();
      } else {
        this.observer?.unobserve(more);
        this.observer?.observe(more);
      }
    };
    more.onclick = () => void load();
    if (typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) void load();
      }, { root: scroll, rootMargin: "300px" });
      this.observer.observe(more);
    }
    void load();
  }
}

export function registerJournalsView(plugin: Plugin): void {
  plugin.registerView(VIEW_TYPE, leaf => new JournalsView(leaf));
  const open = async (): Promise<void> => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await plugin.app.workspace.revealLeaf(leaf);
  };
  addDashboardRibbonIcon(plugin, "calendar-days", "Open journals", () => void open());
  plugin.addCommand({ id: "open-journals", name: "Open journals", callback: () => void open() });
}
