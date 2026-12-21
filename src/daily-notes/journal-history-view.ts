import { App, Component, getFrontMatterInfo, MarkdownRenderer, MarkdownView, TFile, setIcon } from "obsidian";
import { isDailyNote } from "./activity";
import { compareJournalNames, journalDate, journalTitle } from "./journal-date";
import { localDay } from "./today-model";

const PAGE_SIZE = 10;

export async function renderJournalReview(
  app: App, root: HTMLElement, scope: Component, isCurrent: () => boolean
): Promise<void> {
  const today = localDay(new Date());
  const files = app.vault.getMarkdownFiles().filter(file => journalDate(file.basename) && file.basename <= today
    && isDailyNote(app.metadataCache.getFileCache(file)?.frontmatter ?? {}))
    .sort((a, b) => compareJournalNames(a.basename, b.basename) || a.path.localeCompare(b.path));
  const heading = root.createDiv({ cls: "manager-review-journal-heading" });
  heading.createEl("h3", { text: "Journal history" });
  heading.createSpan({ cls: "manager-today-muted", text: `${files.length} ${files.length === 1 ? "day" : "days"}` });
  if (!files.length) {
    root.createEl("p", { cls: "manager-today-muted", text: "No daily notes through today. Journal history uses dated notes (YYYY-MM-DD) with type [[🗓️]].", attr: { role: "status" } });
    return;
  }
  const list = root.createDiv({ cls: "manager-history-list" });
  const status = root.createDiv({ cls: "manager-today-muted", attr: { role: "status" } });
  const more = root.createEl("button", { cls: "manager-history-more", text: "Load older days", attr: { title: "Load older days", "aria-label": "Load older days" } });
  let index = 0;
  let shown = 0;
  let loading = false;

  const renderMarkdown = async (markdown: string, target: HTMLElement, file: TFile) => {
    target.addClass("markdown-rendered");
    await MarkdownRenderer.render(app, markdown, target, file.path, scope);
    if (!isCurrent()) return;
    target.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(box => { box.disabled = true; });
    target.addEventListener("click", event => {
      const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
      const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      void app.workspace.openLinkText(path, file.path, true);
    });
  };

  const load = async () => {
    if (loading || !isCurrent()) return;
    loading = true;
    more.disabled = true;
    status.setText("Loading daily notes…");
    const end = Math.min(index + PAGE_SIZE, files.length);
    while (index < end && isCurrent()) {
      const file = files[index++];
      try {
        const source = await app.vault.cachedRead(file);
        if (!isCurrent()) return;
        const body = source.slice(getFrontMatterInfo(source).contentStart);
        const day = list.createEl("article", { cls: "manager-review-day" });
        const header = day.createDiv({ cls: "manager-review-date" });
        const title = header.createEl("a", { text: file.basename, cls: "manager-history-day-title", attr: { title: journalTitle(file.basename), href: "#" } });
        title.onclick = event => { event.preventDefault(); void app.workspace.getLeaf(true).openFile(file); };
        const date = journalDate(file.basename)!;
        header.createDiv({ cls: "manager-review-weekday", text: date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) });
        const sections = day.createDiv({ cls: "manager-review-sections" });
        const headings = app.metadataCache.getFileCache(file)?.headings ?? [];
        const level = headings.reduce((min, heading) => Math.min(min, heading.level), 6);
        const boundaries = headings.filter(heading => heading.level <= Math.max(2, level));
        const panel = (markdown: string) => renderMarkdown(markdown, sections.createDiv({ cls: "manager-today-panel" }), file);
        const intro = source.slice(source.length - body.length, boundaries[0]?.position.start.offset ?? source.length);
        if (intro.trim() || !boundaries.length) await panel(intro);
        for (const [index, heading] of boundaries.entries()) {
          if (!isCurrent()) return;
          const label = heading.heading.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").trim() || heading.heading;
          if (/^timelines?$/i.test(label)) continue;
          const icons: Record<string, string> = { tasks: "list-todo", trackers: "activity", jotting: "notebook-pen" };
          const sectionHeader = sections.createDiv({ cls: "manager-today-section-header" });
          const headingEl = sectionHeader.createEl("h2", { cls: "manager-dashboard-heading" });
          const sectionLink = headingEl.createEl("button", {
            cls: "manager-dashboard-section-link",
            attr: { title: "Open " + label + " in daily note", "aria-label": "Open " + label + " in daily note" }
          });
          setIcon(sectionLink.createSpan({ cls: "manager-dashboard-heading-icon" }), icons[label.toLowerCase()] ?? "file-text");
          sectionLink.createSpan({ text: label });
          sectionLink.onclick = async () => {
            const currentHeading = app.metadataCache.getFileCache(file)?.headings?.find(item =>
              item.heading === heading.heading && item.position.start.offset === heading.position.start.offset
            ) ?? heading;
            const line = currentHeading.position.start.line;
            const leaf = app.workspace.getLeaf(true);
            await leaf.openFile(file, { active: true, eState: { line } });
            if (leaf.view instanceof MarkdownView && leaf.view.getMode() === "source") {
              const position = { line, ch: 0 };
              leaf.view.editor.setCursor(position);
              leaf.view.editor.scrollIntoView({ from: position, to: position }, true);
            }
          };
          await panel(source.slice(heading.position.end.offset, boundaries[index + 1]?.position.start.offset ?? source.length));
        }
        shown++;
      } catch {
        if (!isCurrent()) return;
        list.createDiv({ cls: "manager-today-muted", text: "Could not read " + file.basename + "." });
      }
    }
    if (!isCurrent()) return;
    loading = false;
    more.disabled = false;
    more.hidden = index >= files.length;
    status.setText(index < files.length ? shown + " of " + files.length + " days shown"
      : shown ? shown + (shown === 1 ? " day shown" : " days shown") : "No matching entries found.");
  };
  more.onclick = () => void load();
  await load();
}
