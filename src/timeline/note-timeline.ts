import { MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { localDay } from "../daily-notes/today-model";

import { JottingTime, resolveJottingTime } from "./jotting-time";
import { DEFAULT_TIMELINE_FOLDER, TimelineNotes } from "./timeline-notes";
import type { CalendarItem } from "./calendar-timeline";

import { snapshot, Snapshot } from "./timeline-changes";
import type { FrequentTimelineLog } from "./frequent-timeline-logs";

export interface NoteActivity { time: number; endTime?: number; path: string; kind: "Created" | "Updated" | "Renamed" | "Checked" | "Reopened" | "Logged"; detail?: string; relatedNotes?: readonly string[]; sequence?: number; display?: string; allDay?: boolean; label?: string; sourceRow?: string; originalDetail?: string; }

export class NoteTimeline {
  private readonly listeners = new Set<(day: string) => void>();
  private pending = Promise.resolve();
  private warned = false;
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly dashboardEdits = new Set<TFile>();
  private finishEdit?: (file: TFile, content: string) => void;
  private readonly markdown: TimelineNotes;
  constructor(private plugin: Plugin, getTimelineFolder: () => string = () => DEFAULT_TIMELINE_FOLDER) {
    this.markdown = new TimelineNotes(plugin.app, getTimelineFolder, (file, transform) => this.processManagedWrite(file, transform));
    const { vault, workspace } = plugin.app;
    let active = true;
    plugin.register(() => { active = false; });
    workspace.onLayoutReady(() => {
      if (!active) return;
      this.pending = this.pending.then(async () => {
        const adapter = vault.adapter;
        if (await adapter.exists(this.directory())) {
          const listing = await adapter.list(this.directory());
          for (const path of listing.files) {
            const day = path.match(/(?:^|\/)(\d{4}-\d{2}-\d{2})\.jsonl$/)?.[1];
            if (!day) continue;
            if (!await this.markdown.hasDay(day)) await this.markdown.save(day, await this.readLegacy(day));
            await adapter.rename(path, path + ".migrated");
          }
        }
        const migration = await this.markdown.migrateArchive();
        if (migration.notesMoved) {
          new Notice(migration.folderRemoved
            ? `Moved Timeline history into daily notes and removed the old Timeline folder (${migration.notesMoved} day${migration.notesMoved === 1 ? "" : "s"}).`
            : `Moved Timeline history into daily notes (${migration.notesMoved} day${migration.notesMoved === 1 ? "" : "s"}).`);
        }
      }).catch(error => {
        new Notice("Could not move all Timeline history into daily notes. The old Timeline archive was kept. "
          + (error instanceof Error ? error.message : String(error)));
      });
      const snapshots = this.snapshots;
      const prime = async (file: TFile) => {
        const path = file.path;
        if (snapshots.has(path) || this.markdown.ignores(path)) return;
        try {
          const content = await vault.cachedRead(file);
          if (active && file.path === path && !snapshots.has(path)) snapshots.set(path, snapshot(content));
        } catch { /* The file may have moved during indexing. */ }
      };
      const drafts = new Map<TFile, string>();
      const finish = (file: TFile, content: string) => {
        drafts.delete(file);
        const previous = snapshots.get(file.path);
        const current = snapshot(content);
        snapshots.set(file.path, current);
        // Task checkbox changes intentionally do not create timeline entries.
      };
      this.finishEdit = finish;
      const editingView = () => {
        const view = workspace.getActiveViewOfType(MarkdownView);
        return view?.getMode() === "source" ? view : null;
      };
      const finishClosedEditors = () => {
        const editing = editingView()?.file;
        for (const [file, content] of drafts) if (file !== editing) finish(file, content);
      };
      plugin.registerEvent(workspace.on("editor-change", (editor, info) => {
        if (info.file && !this.markdown.ignores(info.file.path)) drafts.set(info.file, editor.getValue());
      }));
      plugin.registerEvent(plugin.app.metadataCache.on("changed", (file, content) => {
        if (this.markdown.ignores(file.path)) {
          this.notifyPath(file.path);
          return;
        }
        if (this.dashboardEdits.has(file)) return;
        const view = editingView();
        if (view && view.file === file) {
          drafts.set(file, view.editor.getValue());
        } else {
          finish(file, content);
        }
      }));
      plugin.registerEvent(workspace.on("active-leaf-change", finishClosedEditors));
      plugin.registerEvent(workspace.on("layout-change", finishClosedEditors));
      plugin.addCommand({
        id: "finish-timeline-edit",
        name: "Finish editing and update timeline",
        editorCallback: (editor, info) => {
          if (info.file && !this.markdown.ignores(info.file.path)) finish(info.file, editor.getValue());
        },
      });
      plugin.register(() => {
        for (const [file, content] of drafts) finish(file, content);
      });
      plugin.registerEvent(vault.on("create", file => {
        if (file instanceof TFile && file.extension === "md") { this.notifyPath(file.path); void prime(file); }
      }));
      plugin.registerEvent(vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        const previous = snapshots.get(oldPath);
        snapshots.delete(oldPath);
        if (previous) snapshots.set(file.path, previous);
        this.notifyPath(oldPath);
        this.notifyPath(file.path);
      }));
      plugin.registerEvent(vault.on("delete", file => { this.notifyPath(file.path); snapshots.delete(file.path); if (file instanceof TFile) drafts.delete(file); }));
      plugin.registerEvent(workspace.on("file-open", file => { finishClosedEditors(); if (file) void prime(file); }));
      const opened = workspace.getActiveFile();
      if (opened) void prime(opened);
      void (async () => {
        for (const file of vault.getMarkdownFiles()) {
          if (!active) return;
          await prime(file);
        }
      })();
    });
  }
  private notifyPath(path: string): void {
    const day = this.markdown.dayForPath(path);
    if (day) this.listeners.forEach(notify => notify(day));
  }
  private directory(): string {
    return (this.plugin.manifest.dir ?? this.plugin.app.vault.configDir + "/plugins/" + this.plugin.manifest.id) + "/timeline";
  }
  subscribe(callback: (day: string) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
  dailyPath(day: string): string { return this.markdown.dailyPath(day); }

  private async processManagedWrite(file: TFile, transform: (source: string) => string): Promise<void> {
    if (this.dashboardEdits.has(file)) throw new Error("A managed note update is already in progress.");
    this.dashboardEdits.add(file);
    let before = "", after = "";
    try {
      await this.plugin.app.vault.process(file, source => {
        before = source;
        after = transform(source);
        return after;
      });
      this.snapshots.set(file.path, snapshot(after));
      this.finishEdit?.(file, after);
    } finally {
      this.dashboardEdits.delete(file);
    }
  }

  async read(day: string): Promise<NoteActivity[]> {
    await this.pending;
    return this.markdown.read(day);
  }
  async latestLog(): Promise<NoteActivity | undefined> {
    await this.pending;
    return this.markdown.latestLog(new Date());
  }
  async readRange(start: string, end: string): Promise<NoteActivity[]> {
    await this.pending;
    return this.markdown.readRange(start, end);
  }
  async frequentLogs(limit = 100): Promise<FrequentTimelineLog[]> {
    await this.pending;
    return this.markdown.frequentLogs(limit);
  }
  async editTasks(file: TFile, transform: (source: string) => string): Promise<void> {
    await this.processManagedWrite(file, transform);
    await this.pending;
  }
  async jot(text: string, selection?: JottingTime): Promise<void> {
    const timing = selection ? resolveJottingTime(selection) : { time: Date.now() };
    const day = selection?.day ?? localDay(new Date(timing.time));
    const event: NoteActivity = { ...timing, path: "", kind: "Logged", detail: text, sequence: selection ? Date.now() : undefined };
    const write = this.pending.then(() => this.markdown.save(day, [event])).then(() => {
      this.listeners.forEach(notify => notify(day));
    });
    this.pending = write.catch(() => {});
    return write;
  }
  editEntry(day: string, item: NoteActivity, title: string, selection: JottingTime, relatedNotes?: readonly string[]): Promise<void> {
    const timing = resolveJottingTime(selection);
    const write = this.pending.then(() => this.markdown.edit(day, item, title, timing, relatedNotes)).then(() => {
      this.listeners.forEach(notify => notify(day));
    });
    this.pending = write.catch(() => {});
    return write;
  }
  deleteEntry(day: string, item: NoteActivity): Promise<void> {
    const write = this.pending.then(() => this.markdown.delete(day, item)).then(() => {
      this.listeners.forEach(notify => notify(day));
    });
    this.pending = write.catch(() => {});
    return write;
  }
  saveSchedule(day: string, events: CalendarItem[]): Promise<void> {
    const write = this.pending.then(() => this.markdown.save(day, [], events)).then(() => { this.listeners.forEach(notify => notify(day)); });
    this.pending = write.catch(() => {});
    return write;
  }
  private async readLegacy(day: string): Promise<NoteActivity[]> {
    const path = this.directory() + "/" + day + ".jsonl";
    const adapter = this.plugin.app.vault.adapter;
    if (!await adapter.exists(path)) return [];
    const records: NoteActivity[] = [];
    for (const line of (await adapter.read(path)).split("\n")) {
      if (!line) continue;
      try {
        const item = JSON.parse(line);
        if (item && Number.isFinite(item.time) && typeof item.path === "string" && ["Created", "Updated", "Renamed", "Checked", "Reopened", "Logged"].includes(item.kind)) records.push(item);
      } catch { /* Retain other entries if a write was interrupted. */ }
    }
    return records;
  }
}
