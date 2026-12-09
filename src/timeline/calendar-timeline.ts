import { FileSystemAdapter, Platform, Plugin } from "obsidian";

export interface CalendarItem { title: string; calendar: string; start: number; end: number; allDay: boolean; }

export class AppleSchedule {
  constructor(private plugin: Plugin) {}
  get supported(): boolean { return Platform.isDesktopApp && Platform.isMacOS; }
  private get key(): string {
    const adapter = this.plugin.app.vault.adapter;
    return "obsidian-manager:calendar:" + (adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "");
  }
  get connected(): boolean { return this.supported && window.localStorage.getItem(this.key) === "yes"; }
  set connected(value: boolean) {
    if (value) window.localStorage.setItem(this.key, "yes");
    else window.localStorage.removeItem(this.key);
  }

  async read(from: number, until: number, connect: boolean): Promise<CalendarItem[]> {
    const adapter = this.plugin.app.vault.adapter;
    if (!this.supported || !(adapter instanceof FileSystemAdapter)) throw new Error("Apple Calendar requires Obsidian on macOS.");
    const fs: typeof import("fs/promises") = require("fs/promises");
    const path: typeof import("path") = require("path");
    const { tmpdir }: typeof import("os") = require("os");
    const { execFile }: typeof import("child_process") = require("child_process");
    const dir = this.plugin.manifest.dir ?? this.plugin.app.vault.configDir + "/plugins/" + this.plugin.manifest.id;
    const helper = path.join(adapter.getBasePath(), dir, "Manager Calendar.app");
    try { await fs.access(path.join(helper, "Contents/MacOS/ManagerCalendar")); }
    catch { throw new Error("Install Manager Calendar.app alongside main.js using the macOS deployment script."); }

    const folder = await fs.mkdtemp(path.join(tmpdir(), "manager-calendar-"));
    const output = path.join(folder, "events.json");
    try {
      await fs.writeFile(output, "", { mode: 0o600 });
      await new Promise<void>((resolve, reject) => {
        execFile("/usr/bin/open", ["-W", "-n", "-g", "-a", helper, "--stdout", output, "--args",
          String(from / 1000), String(until / 1000), connect ? "connect" : "read"],
        { timeout: 120000 }, error => error ? reject(new Error("The calendar helper could not run. Check its installation and retry.")) : resolve());
      });
      const result = JSON.parse(await fs.readFile(output, "utf8"));
      if (result.error === "permission") throw new Error("Allow Manager Calendar in System Settings > Privacy & Security > Calendars, then retry.");
      if (!Array.isArray(result.events)) throw new Error("The calendar helper returned an unexpected response.");
      return result.events.filter((e: CalendarItem) => e && typeof e.title === "string" && typeof e.calendar === "string"
        && Number.isFinite(e.start) && Number.isFinite(e.end) && typeof e.allDay === "boolean");
    } finally { await fs.rm(folder, { recursive: true, force: true }); }
  }
}
