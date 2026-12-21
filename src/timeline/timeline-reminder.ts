import { FileSystemAdapter, Notice, Platform, Plugin } from "obsidian";
import type { ChildProcess } from "child_process";
import { localDay } from "../daily-notes/today-model";
import { latestTimelineLog } from "./latest-timeline-log";
import { timelineNoteColor } from "./timeline-cover";
import type { TimelineColorOptions } from "./folder-colors";
import type { NoteTimeline } from "./note-timeline";

function colorHex(value: string | undefined, document: Document): string {
  if (!value) return "";
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.fillStyle = "transparent";
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  return alpha ? [red, green, blue].map(component => component.toString(16).padStart(2, "0")).join("") : "";
}

interface Reminder {
  title: string;
  color: string;
  startedAt: number;
}

export class TimelineReminder {
  private process?: ChildProcess;
  private active = true;
  private revision = 0;

  constructor(
    private plugin: Plugin, private notes: NoteTimeline, private getTimelineColors: () => TimelineColorOptions
  ) {
    plugin.register(() => {
      this.active = false;
      this.closeWindow();
    });
    if (this.supported) plugin.app.workspace.onLayoutReady(() => void this.startLatestToday());
  }

  get supported(): boolean {
    return Platform.isDesktopApp && Platform.isMacOS;
  }

  private async startLatestToday(): Promise<void> {
    if (!this.active || this.process) return;
    const revision = this.revision;
    const day = localDay(new Date());
    try {
      const logs = await this.notes.read(day);
      if (!this.active || this.process || this.revision !== revision || localDay(new Date()) !== day) return;
      const latest = latestTimelineLog(logs);
      if (latest?.detail) this.start(latest.detail, day, document.body, latest.time, latest.path, latest.relatedNotes);
    } catch {
      if (this.active && this.revision === revision) new Notice("Could not restore today’s Timeline Reminder.");
    }
  }

  start(activity: string, day: string, source: HTMLElement, startedAt = Date.now(),
    path = "", relatedNotes: readonly string[] = []): void {
    if (!this.active || !this.supported) return;
    const { folder, rules } = this.getTimelineColors();
    const color = timelineNoteColor(this.plugin.app, activity, path, this.notes.dailyPath(day), relatedNotes, rules, folder)
      ?? source.ownerDocument.defaultView?.getComputedStyle(source).getPropertyValue("--interactive-accent").trim();
    const title = Array.from(activity
      .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, path: string, alias?: string) => alias ?? path)
      .replace(/[\s\u0000]+/g, " ").trim()).slice(0, 180).join("");
    if (!title) return;
    const reminder = { title, color: colorHex(color, source.ownerDocument), startedAt };
    this.openWindow(reminder);
  }

  async reopen(source: HTMLElement): Promise<void> {
    if (!this.active || !this.supported) return;
    const revision = ++this.revision;
    try {
      const latest = await this.notes.latestLog();
      if (!this.active || revision !== this.revision) return;
      if (!latest?.detail) {
        new Notice("No Timeline log is available for the reminder.");
        return;
      }
      this.start(latest.detail, localDay(new Date(latest.time)), source, latest.time, latest.path, latest.relatedNotes);
    } catch {
      if (this.active && revision === this.revision) new Notice("Could not reopen the Timeline Reminder.");
    }
  }

  private openWindow(reminder: Reminder): void {
    const adapter = this.plugin.app.vault.adapter;
    if (!this.supported || !(adapter instanceof FileSystemAdapter)) return;
    const { join }: typeof import("path") = require("path");
    const { spawn }: typeof import("child_process") = require("child_process");
    const dir = this.plugin.manifest.dir ?? join(this.plugin.app.vault.configDir, "plugins", this.plugin.manifest.id);
    const executable = join(adapter.getBasePath(), dir, "Manager Calendar.app", "Contents", "MacOS", "ManagerReminder");

    this.revision++;
    this.closeWindow();
    const child = spawn(executable, [reminder.color, String(reminder.startedAt / 1000)], { stdio: ["pipe", "ignore", "ignore"] });
    this.process = child;
    child.on("error", () => {
      if (this.process !== child) return;
      this.closeWindow();
      new Notice("Could not start the Timeline Reminder. Reinstall Manager’s macOS helper.");
    });
    child.on("close", code => {
      if (this.process !== child) return;
      this.process = undefined;
      if (code) new Notice("The Timeline Reminder closed unexpectedly.");
    });
    child.stdin?.on("error", () => {
      if (this.process !== child) return;
      this.closeWindow();
      new Notice("Could not send the activity to the Timeline Reminder.");
    });
    child.stdin?.write(reminder.title + "\n");
  }

  private closeWindow(): void {
    const previous = this.process;
    this.process = undefined;
    previous?.stdin?.destroy();
    previous?.kill();
  }
}
