import { latestTimelineLog } from "./latest-timeline-log";
import { localDay } from "../daily-notes/today-model";
import { App, TFile, TFolder } from "obsidian";
import type { CalendarItem } from "./calendar-timeline";
import type { NoteActivity } from "./note-timeline";
import { deleteTimelineRow, editTimelineRow, parseTimelineRows } from "./timeline-markdown";

import { updateMonth, monthDayBody, monthlyDays } from "./monthly-timeline";

export const DEFAULT_TIMELINE_FOLDER = "🍵 Mindsets/Timelines";
export function normalizeTimelineFolder(value: unknown): string {
  const folder = typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "") : "";
  return folder && !folder.split(/[\\/]/).includes("..") ? folder : DEFAULT_TIMELINE_FOLDER;
}
export const monthlyPath = (day: string, folder: string = DEFAULT_TIMELINE_FOLDER) => normalizeTimelineFolder(folder) + "/" + day.slice(0, 7).replace("-", "") + ".md";
const legacy = "Timeline archive";
const dayName = /^(\d{4}-\d{2}-\d{2}) timeline\.md$/;

export class TimelineNotes {
  constructor(private app: App, private getFolder: () => string = () => DEFAULT_TIMELINE_FOLDER) {}
  monthlyPath(day: string): string { return monthlyPath(day, this.getFolder()); }
  private get folder(): string { return normalizeTimelineFolder(this.getFolder()); }
  ignores(path: string): boolean {
    return path.startsWith(this.folder + "/") || (path.startsWith(legacy + "/") && dayName.test(path.slice(legacy.length + 1)));
  }
  monthForPath(path: string): string | undefined {
    if (!path.startsWith(this.folder + "/")) return;
    const match = path.slice(this.folder.length + 1).match(/^(\d{4})(\d{2})\.md$/);
    return match ? match[1] + "-" + match[2] : undefined;
  }
  async hasDay(day: string): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(this.monthlyPath(day));
    return file instanceof TFile && monthlyDays(await this.app.vault.read(file)).has(day);
  }
  async read(day: string): Promise<NoteActivity[]> {
    const file = this.app.vault.getAbstractFileByPath(this.monthlyPath(day));
    return file instanceof TFile ? parseTimelineRows(monthDayBody(await this.app.vault.read(file), day), day) : [];
  }
  async latestLog(now: Date): Promise<NoteActivity | undefined> {
    const folder = this.app.vault.getAbstractFileByPath(this.folder);
    if (!(folder instanceof TFolder)) return;
    const today = localDay(now);
    const files = folder.children.filter((file): file is TFile =>
      file instanceof TFile && !!this.monthForPath(file.path) && file.path <= this.monthlyPath(today))
      .sort((a, b) => b.path.localeCompare(a.path));
    for (const file of files) {
      const source = await this.app.vault.cachedRead(file);
      const month = this.monthForPath(file.path);
      const days = [...monthlyDays(source)].sort(([a], [b]) => b.localeCompare(a));
      for (const [day, range] of days) {
        if (day > today || day.slice(0, 7) !== month) continue;
        const latest = latestTimelineLog(parseTimelineRows(source.slice(range.start, range.end), day), now.getTime());
        if (latest) return latest;
      }
    }
  }

  async readRange(start: string, end: string): Promise<NoteActivity[]> {
    const month = new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, 1);
    const paths: string[] = [];
    for (;;) {
      const day = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-01`;
      if (day >= end) break;
      paths.push(this.monthlyPath(day));
      month.setMonth(month.getMonth() + 1);
    }
    const batches = await Promise.all(paths.map(async path => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return [];
      const source = await this.app.vault.cachedRead(file);
      const entries: NoteActivity[] = [];
      for (const [day, range] of monthlyDays(source)) {
        if (day >= start && day < end) entries.push(...parseTimelineRows(source.slice(range.start, range.end), day));
      }
      return entries;
    }));
    return batches.flat();
  }
  async edit(day: string, item: NoteActivity, title: string, timing: { time: number }, relatedNotes?: readonly string[]): Promise<void> {
    const vault = this.app.vault;
    const file = vault.getAbstractFileByPath(this.monthlyPath(day));
    if (!(file instanceof TFile)) throw new Error("Timeline note no longer exists.");
    await vault.process(file, source => {
      const range = monthlyDays(source).get(day);
      if (!range) throw new Error("Timeline date no longer exists.");
      const body = source.slice(range.start, range.end);
      return source.slice(0, range.start) + editTimelineRow(body, item, title, timing, relatedNotes) + source.slice(range.end);
    });
  }
  async delete(day: string, item: NoteActivity): Promise<void> {
    const vault = this.app.vault;
    const file = vault.getAbstractFileByPath(this.monthlyPath(day));
    if (!(file instanceof TFile)) throw new Error("Timeline note no longer exists.");
    await vault.process(file, source => {
      const range = monthlyDays(source).get(day);
      if (!range) throw new Error("Timeline date no longer exists.");
      const body = source.slice(range.start, range.end);
      return source.slice(0, range.start) + deleteTimelineRow(body, item) + source.slice(range.end);
    });
  }
  async undoCheck(path: string, detail?: string): Promise<string | undefined> {
    if (!detail) return;
    const { vault } = this.app;
    const files = vault.getMarkdownFiles().filter(file => this.monthForPath(file.path)).sort((a,b) => b.path.localeCompare(a.path));
    for (const file of files) {
      let removed: string | undefined;
      await vault.process(file, source => {
        const days = [...monthlyDays(source)].sort(([a], [b]) => b.localeCompare(a));
        for (const [day, range] of days) {
          const lines = source.slice(range.start, range.end).match(/[^\n]*\n|[^\n]+$/g) ?? [];
          for (let i = lines.length - 1; i >= 0; i--) {
            const item = parseTimelineRows(lines[i], day)[0];
            if (item?.kind !== "Checked" || (item.originalDetail ?? item.detail) !== detail || (item.path && item.path !== path)) continue;
            lines.splice(i, 1);
            removed = day;
            return source.slice(0, range.start) + lines.join("") + source.slice(range.end);
          }
        }
        return source;
      });
      if (removed) return removed;
    }
  }
  async save(day: string, activity: NoteActivity[], schedule?: CalendarItem[], imported = ""): Promise<void> {
    const { vault } = this.app;
    const path = this.monthlyPath(day);
    const archive = vault.getAbstractFileByPath(path);
    const update = (s: string) => updateMonth(s, day, activity, schedule, imported);
    if (archive instanceof TFile) {
      const current = await vault.read(archive);
      if (update(current) !== current) await vault.process(archive, update);
    } else {
      const content = update("");
      if (!content) return;
      let current = "";
      for (const part of this.folder.split("/")) {
        current = current ? `${current}/${part}` : part;
        if (!vault.getAbstractFileByPath(current)) await vault.createFolder(current);
      }
      await vault.create(path, content);
    }
  }
}
