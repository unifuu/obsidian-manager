import { App, Component, getFrontMatterInfo, MarkdownRenderer, TFile } from "obsidian";
import { ActivitySettings, isDailyNote, readMinutes, renderActivityChart } from "./activity";
import { analyzeJournal, JournalHistory } from "./journal-history-model";
import { compareJournalNames, journalDate, journalTitle } from "./journal-date";
import { localDay } from "./today-model";

export type HistoryTab = "Stream" | "Review" | "Clips" | "Overview";
const PAGE_SIZE = 10;

export async function renderJournalHistory(
  app: App, root: HTMLElement, scope: Component, tab: HistoryTab,
  isCurrent: () => boolean, settings: ActivitySettings
): Promise<void> {
  const descriptions = {
    Stream: "Timestamped entries across your daily notes.",
    Review: "Read your previous daily notes, newest first.",
    Clips: "Links, #clip entries, and information saved in Clips or Links sections.",
    Overview: "Task, tracker, journal, and recorded activity totals for each day."
  };
  root.createEl("p", { cls: "manager-today-muted manager-history-description", text: descriptions[tab] });
  const today = localDay(new Date());
  const files = app.vault.getMarkdownFiles().filter(file => journalDate(file.basename) && file.basename <= today
    && (tab !== "Review" || file.basename < today)
    && isDailyNote(app.metadataCache.getFileCache(file)?.frontmatter ?? {}))
    .sort((a, b) => compareJournalNames(a.basename, b.basename) || a.path.localeCompare(b.path));
  const list = root.createDiv({ cls: "manager-history-list" });
  const status = root.createDiv({ cls: "manager-today-muted", attr: { role: "status" } });
  const more = root.createEl("button", { text: "Load older days", cls: "manager-history-more" });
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

  const renderOverview = (panel: HTMLElement, data: JournalHistory, file: TFile) => {
    const stats = panel.createDiv({ cls: "manager-history-stats" });
    const items = [
      ["Tasks", data.tasks.completed + "/" + data.tasks.total],
      ["Trackers", data.trackers.completed + "/" + data.trackers.total],
      ["Journal entries", String(data.entries.length)],
      ["Clips", String(data.clips.length)]
    ];
    for (const [label, value] of items) {
      const tile = stats.createDiv({ cls: "manager-history-stat" });
      tile.createDiv({ text: value, cls: "manager-history-value" });
      tile.createDiv({ text: label, cls: "manager-today-muted" });
    }
    const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    if (settings.activities.some(activity => readMinutes(frontmatter[activity.property]) > 0)) {
      renderActivityChart(panel, frontmatter, settings);
    }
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
        const data = analyzeJournal(body);
        if ((tab === "Stream" && !data.entries.length) || (tab === "Clips" && !data.clips.length)) continue;
        const day = list.createEl("article", { cls: "manager-history-day" });
        const header = day.createDiv({ cls: "manager-history-day-header" });
        const title = header.createEl("button", { text: journalTitle(file.basename), cls: "manager-history-day-title", attr: { title: "Open daily note" } });
        title.onclick = () => void app.workspace.getLeaf(true).openFile(file);
        if (tab === "Stream") {
          header.createSpan({ text: data.entries.length + " entries", cls: "manager-today-muted" });
          for (const entry of data.entries) {
            const row = day.createDiv({ cls: "manager-history-stream-row" });
            row.createSpan({ text: entry.time, cls: "manager-history-time" });
            await renderMarkdown(entry.markdown, row.createDiv({ cls: "manager-history-stream-content" }), file);
            if (!isCurrent()) return;
          }
        } else if (tab === "Clips") {
          header.createSpan({ text: data.clips.length + " clips", cls: "manager-today-muted" });
          for (const clip of data.clips) {
            await renderMarkdown(clip, day.createDiv({ cls: "manager-history-clip" }), file);
            if (!isCurrent()) return;
          }
        } else if (tab === "Review") {
          await renderMarkdown(body, day.createDiv({ cls: "manager-today-panel" }), file);
        } else renderOverview(day, data, file);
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
    status.setText(index < files.length ? shown + " matching days · " + index + " of " + files.length + " notes checked"
      : shown ? shown + " matching days" : "No matching entries found.");
  };
  more.onclick = () => void load();
  await load();
}
