import { Plugin, TFile } from "obsidian";
import { extractLinkPath, resolveNote } from "../shared/note-links";

const SHOW_DELAY_MS = 250;
const HIDE_DELAY_MS = 120;

export class CoverPreview {
  private preview: HTMLDivElement | null = null;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private activeLink: HTMLElement | null = null;
  private previewGeneration = 0;

  constructor(private plugin: Plugin, private getCoverField: () => string) {}
  private get app() { return this.plugin.app; }

  register(): void {
    this.preview = document.body.createDiv({ cls: "obsidian-eve-hover-preview" });
    this.preview.setAttribute("role", "tooltip");
    this.preview.style.display = "none";

    // Navigation can replace the hovered editor element before its pointer-out
    // event is delivered, so dismiss the preview at both navigation boundaries.
    this.plugin.registerEvent(this.app.workspace.on("file-open", () => this.hidePreview()));
    this.plugin.registerEvent(this.app.workspace.on("active-leaf-change", () => this.hidePreview()));

    this.plugin.registerDomEvent(document, "pointerover", (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLElement>("a.internal-link, .cm-hmd-internal-link");
      if (!link || link === this.activeLink) return;
      this.clearHideTimer();
      this.activeLink = link;
      this.schedulePreview(link);
    });

    this.plugin.registerDomEvent(document, "pointerout", (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLElement>("a.internal-link, .cm-hmd-internal-link");
      if (!link || link !== this.activeLink) return;
      this.scheduleHide();
    });

    this.plugin.registerDomEvent(document, "pointerdown", () => this.hidePreview());
    this.plugin.registerDomEvent(document, "click", (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("a.internal-link, .cm-hmd-internal-link")) {
        this.hidePreview();
      }
    }, { capture: true });
    this.plugin.register(() => { this.hidePreview(); this.preview?.remove(); this.preview = null; });
  }

  private schedulePreview(link: HTMLElement): void {
    this.clearShowTimer();
    const generation = this.previewGeneration;
    this.showTimer = window.setTimeout(() => {
      const preview = this.preview;
      if (!preview || !this.isCurrentPreview(link, generation)) return;
      const target = link.getAttribute("data-href") ?? link.textContent?.trim();
      const note = target ? resolveNote(this.app, target) : null;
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

  private coverUrl(note: TFile): string | null {
    const rawCover = this.app.metadataCache.getFileCache(note)?.frontmatter?.[this.getCoverField()];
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

}
