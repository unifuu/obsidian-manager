import { App, TFile } from "obsidian";
import type { CalendarItem } from "./calendar-timeline";
import type { NoteActivity } from "./note-timeline";
import { editTimelineRow, parseTimelineRows } from "./timeline-markdown";

import { updateMonth, monthDayBody, monthlyDays } from "./monthly-timeline";

const folder = "🍵 Mindset/Timelines";
export const monthlyPath = (day: string) => folder + "/" + day.slice(0, 7).replace("-", "") + ".md";
const legacy = "Timeline archive";
const dayName = /^(\d{4}-\d{2}-\d{2}) timeline\.md$/;

export class TimelineNotes {
  constructor(private app: App) {}
  ignores(path: string): boolean {
    return path.startsWith(folder + "/") || (path.startsWith(legacy + "/") && dayName.test(path.slice(legacy.length + 1)));
  }
  monthForPath(path: string): string | undefined {
    if (!path.startsWith(folder + "/")) return;
    const match = path.slice(folder.length + 1).match(/^(\d{4})(\d{2})\.md$/);
    return match ? match[1] + "-" + match[2] : undefined;
  }
  async hasDay(day: string): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(monthlyPath(day));
    return file instanceof TFile && monthlyDays(await this.app.vault.read(file)).has(day);
  }
  async read(day: string): Promise<NoteActivity[]> {
    const file = this.app.vault.getAbstractFileByPath(monthlyPath(day));
    return file instanceof TFile ? parseTimelineRows(monthDayBody(await this.app.vault.read(file), day), day) : [];
  }
  async edit(day: string, item: NoteActivity, title: string, timing: { time: number }): Promise<void> {
    const vault = this.app.vault;
    const file = vault.getAbstractFileByPath(monthlyPath(day));
    if (!(file instanceof TFile)) throw new Error("Timeline note no longer exists.");
    await vault.process(file, source => {
      const range = monthlyDays(source).get(day);
      if (!range) throw new Error("Timeline date no longer exists.");
      const body = source.slice(range.start, range.end);
      return source.slice(0, range.start) + editTimelineRow(body, item, title, timing) + source.slice(range.end);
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
    const path = monthlyPath(day);
    const archive = vault.getAbstractFileByPath(path);
    const update = (s: string) => updateMonth(s, day, activity, schedule, imported);
    if (archive instanceof TFile) {
      const current = await vault.read(archive);
      if (update(current) !== current) await vault.process(archive, update);
    } else {
      const content = update("");
      if (!content) return;
      for (const dir of ["🍵 Mindset", folder]) if (!vault.getAbstractFileByPath(dir)) await vault.createFolder(dir);
      await vault.create(path, content);
    }
  }
}
