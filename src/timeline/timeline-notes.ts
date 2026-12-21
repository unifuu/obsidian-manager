import { App, TFile, TFolder } from "obsidian";
import { dailyNoteDay, dailyNoteFilePath, findDailyNotesForDay, findDailyNotesInRange, openOrCreateDailyNote } from "../daily-notes/daily-note-open";
import { localDay } from "../daily-notes/today-model";
import { latestTimelineLog } from "./latest-timeline-log";
import type { CalendarItem } from "./calendar-timeline";
import type { NoteActivity } from "./note-timeline";
import { deleteTimelineRow, editTimelineRow, parseTimelineRows, timelineContent, updateTimelineMarkdown } from "./timeline-markdown";
import { rankFrequentTimelineLogs, type FrequentTimelineLog } from "./frequent-timeline-logs";
import { monthlyDays } from "./monthly-timeline";

export const DEFAULT_TIMELINE_FOLDER = "🍵 Mindsets/Timelines";
export function normalizeTimelineFolder(value: unknown): string {
  const folder = typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "") : "";
  return folder && !folder.split(/[\\/]/).includes("..") ? folder : DEFAULT_TIMELINE_FOLDER;
}

const open = "<!-- manager:timeline -->";
const close = "<!-- /manager:timeline -->";

function replaceTimelineContent(source: string, content: string): string {
  const start = source.indexOf(open);
  const end = source.indexOf(close, start + open.length);
  if (start < 0 || end < 0) throw new Error("Timeline section markers are missing.");
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  return source.slice(0, start + open.length) + content.replace(/\r?\n/g, newline) + source.slice(end);
}

function assertArchiveHasOnlyDateSections(source: string, days: Map<string, { start: number; end: number }>): void {
  const ranges = [...days.values()];
  let offset = 0;
  for (const line of source.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const dateHeading = /^ {0,3}##[ \t]+\d{4}-\d{2}-\d{2}[ \t]*#*\s*$/.test(line);
    const inDateSection = ranges.some(range => offset >= range.start && offset < range.end);
    if (line.trim() && !dateHeading && !inDateSection) {
      throw new Error("The old Timeline archive contains text outside dated sections. It was kept so that text is not lost.");
    }
    offset += line.length;
  }
}

export interface TimelineArchiveMigration {
  notesMoved: number;
  folderRemoved: boolean;
}

export class TimelineNotes {
  constructor(
    private app: App,
    private getLegacyFolder: () => string = () => DEFAULT_TIMELINE_FOLDER,
    private processManagedWrite: (file: TFile, transform: (source: string) => string) => Promise<void> =
      async (file, transform) => { await this.app.vault.process(file, transform); }
  ) {}

  dailyPath(day: string): string { return dailyNoteFilePath(this.app, day); }

  ignores(path: string): boolean {
    const folder = normalizeTimelineFolder(this.getLegacyFolder());
    const relative = path.startsWith(folder + "/") ? path.slice(folder.length + 1) : "";
    return /^\d{6}\.md$/.test(relative);
  }

  dayForPath(path: string): string | undefined {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? dailyNoteDay(this.app, file) : undefined;
  }

  async hasDay(day: string): Promise<boolean> {
    return (await this.read(day)).length > 0;
  }

  async read(day: string): Promise<NoteActivity[]> {
    const files = findDailyNotesForDay(this.app, day);
    if (files.length > 1) throw new Error(`Multiple daily notes match ${day}.`);
    if (!files.length) return [];
    return parseTimelineRows(timelineContent(await this.app.vault.cachedRead(files[0])), day);
  }

  async latestLog(now: Date): Promise<NoteActivity | undefined> {
    const today = localDay(now);
    const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const notes = findDailyNotesInRange(this.app, "0001-01-01", localDay(tomorrowDate));
    for (const [day, files] of [...notes.entries()].sort(([a], [b]) => b.localeCompare(a))) {
      if (day > today) continue;
      for (const file of files) {
        const latest = latestTimelineLog(parseTimelineRows(timelineContent(await this.app.vault.cachedRead(file)), day), now.getTime());
        if (latest) return latest;
      }
    }
  }

  async readRange(start: string, end: string): Promise<NoteActivity[]> {
    const notes = findDailyNotesInRange(this.app, start, end);
    const days = [...notes.entries()].sort(([a], [b]) => a.localeCompare(b));
    const batches = await Promise.all(days.flatMap(([day, files]) => files.map(async file =>
      parseTimelineRows(timelineContent(await this.app.vault.cachedRead(file)), day))));
    return batches.flat();
  }

  async frequentLogs(limit = 100): Promise<FrequentTimelineLog[]> {
    const notes = findDailyNotesInRange(this.app, "0001-01-01", "9999-12-31");
    const batches = await Promise.all([...notes.entries()].flatMap(([day, files]) => files.map(async file =>
      parseTimelineRows(timelineContent(await this.app.vault.cachedRead(file)), day))));
    return rankFrequentTimelineLogs(batches.flat(), limit);
  }

  async edit(day: string, item: NoteActivity, title: string, timing: { time: number }, relatedNotes?: readonly string[]): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.dailyPath(day));
    if (!(file instanceof TFile)) throw new Error("Daily note no longer exists.");
    await this.processManagedWrite(file, source => {
      const body = timelineContent(source);
      return replaceTimelineContent(source, editTimelineRow(body, item, title, timing, relatedNotes));
    });
  }

  async delete(day: string, item: NoteActivity): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.dailyPath(day));
    if (!(file instanceof TFile)) throw new Error("Daily note no longer exists.");
    await this.processManagedWrite(file, source => replaceTimelineContent(source, deleteTimelineRow(timelineContent(source), item)));
  }

  async undoCheck(path: string, detail?: string): Promise<string | undefined> {
    if (!detail) return;
    const notes = findDailyNotesInRange(this.app, "0001-01-01", "9999-12-31");
    for (const [day, files] of [...notes.entries()].sort(([a], [b]) => b.localeCompare(a))) {
      for (const file of files) {
        let removed = false;
        await this.processManagedWrite(file, source => {
          const body = timelineContent(source);
          const entry = parseTimelineRows(body, day).reverse().find(item =>
            item.kind === "Checked" && (item.originalDetail ?? item.detail) === detail && (!item.path || item.path === path));
          if (!entry) return source;
          removed = true;
          return replaceTimelineContent(source, deleteTimelineRow(body, entry));
        });
        if (removed) return day;
      }
    }
  }

  async save(day: string, activity: NoteActivity[], schedule?: CalendarItem[], imported = ""): Promise<void> {
    if (!activity.length && schedule === undefined && !imported.trim()) return;
    const file = await openOrCreateDailyNote(this.app, day);
    await this.processManagedWrite(file, source => updateTimelineMarkdown(source, activity, schedule, imported));
  }

  async migrateArchive(): Promise<TimelineArchiveMigration> {
    const folderPath = normalizeTimelineFolder(this.getLegacyFolder());
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!(folder instanceof TFolder)) return { notesMoved: 0, folderRemoved: false };
    const files = folder.children.filter((file): file is TFile =>
      file instanceof TFile && file.extension === "md" && /^\d{6}$/.test(file.basename));
    if (!files.length) return { notesMoved: 0, folderRemoved: false };

    const archives = await Promise.all(files.map(async file => {
      const source = await this.app.vault.cachedRead(file);
      const days = monthlyDays(source);
      assertArchiveHasOnlyDateSections(source, days);
      return { file, source, days };
    }));
    let notesMoved = 0;
    for (const archive of archives) {
      for (const [day, range] of archive.days) {
        const section = archive.source.slice(range.start, range.end).trim();
        if (!section) continue;
        const matches = findDailyNotesForDay(this.app, day);
        if (matches.length > 1) throw new Error(`Multiple daily notes match ${day}. The old Timeline archive was kept.`);
        const file = matches[0] ?? await openOrCreateDailyNote(this.app, day);
        const imported = timelineContent(section) || section;
        await this.processManagedWrite(file, source => updateTimelineMarkdown(source, [], undefined, imported));
        notesMoved++;
      }
    }

    for (const archive of archives) await this.app.vault.trash(archive.file, true);
    const remaining = folder.children.length === 0;
    if (remaining) await this.app.vault.delete(folder, true);
    return { notesMoved, folderRemoved: remaining };
  }
}
