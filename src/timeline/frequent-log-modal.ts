import { App, SuggestModal } from "obsidian";
import type { NoteTimeline } from "./note-timeline";
import type { FrequentTimelineLog } from "./frequent-timeline-logs";
import type { TimelineColorOptions } from "./folder-colors";
import { folderEmojiPrefix } from "./folder-colors";
import { linkedActivityNote, timelineNoteColor } from "./timeline-cover";
import { localDay } from "../daily-notes/today-model";

export class FrequentLogModal extends SuggestModal<FrequentTimelineLog> {
  private logs: FrequentTimelineLog[] = [];

  constructor(
    app: App,
    private notes: NoteTimeline,
    private getTimelineColors: () => TimelineColorOptions,
    private choose: (title: string) => void
  ) {
    super(app);
    this.modalEl.addClass("manager-frequent-log-modal");
    this.setPlaceholder("Choose a frequent Timeline log…");
    void notes.frequentLogs().then(logs => {
      this.logs = logs;
      this.inputEl.dispatchEvent(new Event("input"));
    }).catch(() => this.close());
  }

  getSuggestions(query: string): FrequentTimelineLog[] {
    const normalized = query.trim().toLocaleLowerCase();
    return this.logs.filter(log => !normalized || log.title.toLocaleLowerCase().includes(normalized));
  }

  renderSuggestion(log: FrequentTimelineLog, element: HTMLElement): void {
    element.addClass("manager-frequent-log-suggestion");
    const { folder, rules } = this.getTimelineColors();
    const path = this.notes.dailyPath(localDay(new Date(log.lastUsed)));
    const color = timelineNoteColor(this.app, log.title, "", path, log.relatedNotes, rules, folder);
    const dot = element.createSpan({ cls: "manager-frequent-log-dot", attr: { "aria-hidden": "true" } });
    dot.style.setProperty("--manager-timeline-note-color", color ?? "var(--interactive-accent)");
    const link = log.title.match(/\[\[([^\[\]\r\n]+)\]\]/)?.[1];
    if (link) {
      const [target, ...aliases] = link.split("|");
      const note = linkedActivityNote(this.app, target, path);
      if (note) {
        const prefix = folderEmojiPrefix(note.path, aliases.join("|").trim() || target, rules);
        if (prefix) element.createSpan({ cls: "manager-frequent-log-emoji", text: prefix.replace(/[\s\u00a0]+/g, ""), attr: { "aria-hidden": "true" } });
      }
    }
    element.createSpan({ cls: "manager-frequent-log-title", text: log.title.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, alias?: string) => alias || target) });
    element.createSpan({ cls: "suggestion-note", text: `${log.count} ${log.count === 1 ? "use" : "uses"}` });
  }

  onChooseSuggestion(log: FrequentTimelineLog): void {
    this.choose(log.title);
  }
}
