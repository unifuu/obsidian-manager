import { MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { localDay } from "./today-model";

import { TimelineNotes } from "./timeline-notes";
import type { CalendarItem } from "./calendar-timeline";

import { changes, snapshot, Snapshot } from "./timeline-changes";

export interface NoteActivity { time: number; path: string; kind: "Created" | "Updated" | "Renamed" | "Checked" | "Reopened" | "Logged"; detail?: string; sequence?: number; display?: string; allDay?: boolean; label?: string; }

export class NoteTimeline {
  private readonly listeners = new Set<(day: string) => void>();
  private pending = Promise.resolve();
  private warned = false;
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly dashboardEdits = new Set<TFile>();
  private finishEdit?: (file: TFile, content: string) => void;
  private readonly markdown: TimelineNotes;
  constructor(private plugin: Plugin) {
    this.markdown = new TimelineNotes(plugin.app);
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
      }).catch(() => { new Notice("Could not migrate all timeline logs. Existing logs are preserved for retry on reload."); });
      const snapshots = this.snapshots;
      const capture = (file: TFile, kind: "Checked" | "Reopened", detail: string, sequence?: number) => {
        if (file.extension.toLowerCase() !== "md" || this.markdown.ignores(file.path)) return;
        const time = Date.now();
        const path = file.path;
        const day = localDay(new Date(time));
        const event: NoteActivity = { time, path, kind, detail, sequence };
        this.pending = this.pending.then(async () => {
          if (kind === "Reopened") {
            const removedDay = await this.markdown.undoCheck(path, detail);
            if (removedDay) this.listeners.forEach(notify => notify(removedDay));
            return;
          }
          await this.markdown.save(day, [event]);
          this.listeners.forEach(notify => notify(day));
        }).catch(() => {
          if (!this.warned) new Notice("Manager could not save note activity to the timeline.");
          this.warned = true;
        });
      };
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
        if (previous) changes(previous, current).forEach((change, index) => capture(file, change.kind, change.detail, index));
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
          this.notifyMonth(file.path);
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
        if (file instanceof TFile && file.extension === "md") { this.notifyMonth(file.path); void prime(file); }
      }));
      plugin.registerEvent(vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        const previous = snapshots.get(oldPath);
        snapshots.delete(oldPath);
        if (previous) snapshots.set(file.path, previous);
        this.notifyMonth(oldPath);
        this.notifyMonth(file.path);
      }));
      plugin.registerEvent(vault.on("delete", file => { this.notifyMonth(file.path); snapshots.delete(file.path); if (file instanceof TFile) drafts.delete(file); }));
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
  private notifyMonth(path: string): void {
    const month = this.markdown.monthForPath(path);
    if (!month) return;
    for (let day = 1; day <= 31; day++) {
      const date = month + "-" + String(day).padStart(2, "0");
      this.listeners.forEach(notify => notify(date));
    }
  }
  private directory(): string {
    return (this.plugin.manifest.dir ?? this.plugin.app.vault.configDir + "/plugins/" + this.plugin.manifest.id) + "/timeline";
  }
  subscribe(callback: (day: string) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
  async read(day: string): Promise<NoteActivity[]> {
    await this.pending;
    return this.markdown.read(day);
  }
  async editTasks(file: TFile, transform: (source: string) => string): Promise<void> {
    if (this.dashboardEdits.has(file)) throw new Error("Task edit already in progress");
    this.dashboardEdits.add(file);
    let before = "", after = "";
    try {
      await this.plugin.app.vault.process(file, source => {
        before = source;
        after = transform(source);
        return after;
      });
      this.snapshots.set(file.path, snapshot(before));
      this.finishEdit?.(file, after);
    } finally {
      this.dashboardEdits.delete(file);
    }
    await this.pending;
  }
  jot(text: string): Promise<void> {
    const time = Date.now();
    const day = localDay(new Date(time));
    const event: NoteActivity = { time, path: "", kind: "Logged", detail: text };
    const write = this.pending.then(() => this.markdown.save(day, [event])).then(() => {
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
