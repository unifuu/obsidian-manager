import { App, normalizePath, TFile } from "obsidian";
import { isDailyNote } from "./activity";

interface DailyNoteOptions {
  enabled?: boolean;
  folder?: string;
  format?: string;
  template?: string;
}

interface InternalDailyNotes {
  enabled?: boolean;
  instance?: { options?: DailyNoteOptions };
}

interface DailyNoteSettingsAccess {
  internalPlugins?: {
    plugins?: Record<string, InternalDailyNotes | undefined>;
    getPluginById?: (id: string) => InternalDailyNotes | undefined;
  };
  plugins?: { getPlugin: (id: string) => unknown };
}

interface PeriodicNotesPlugin {
  settings?: { daily?: DailyNoteOptions };
}

function dailyNoteOptions(app: App): Required<Pick<DailyNoteOptions, "folder" | "format" | "template">> {
  const access = app as App & DailyNoteSettingsAccess;
  const periodic = access.plugins?.getPlugin("periodic-notes") as PeriodicNotesPlugin | null | undefined;
  const periodicOptions = periodic?.settings?.daily;
  const corePlugin = access.internalPlugins?.getPluginById?.("daily-notes")
    ?? access.internalPlugins?.plugins?.["daily-notes"];
  const options = periodicOptions?.enabled
    ? periodicOptions
    : corePlugin?.instance?.options;
  return {
    folder: typeof options?.folder === "string" ? options.folder.trim() : "",
    format: typeof options?.format === "string" && options.format ? options.format : "YYYY-MM-DD",
    template: typeof options?.template === "string" ? options.template.trim() : ""
  };
}

function fileDailyNoteDay(app: App, file: TFile, options: ReturnType<typeof dailyNoteOptions>): string | undefined {
  if (!isDailyNote(app.metadataCache.getFileCache(file)?.frontmatter ?? {})) return undefined;
  const basename = file.basename || file.path.split("/").pop()?.replace(/\.md$/i, "") || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(basename)) return basename;
  const folder = options.folder ? options.folder.replace(/\\/g, "/").replace(/\/+$/, "") + "/" : "";
  const relative = folder && file.path.startsWith(folder) ? file.path.slice(folder.length) : file.path;
  const withoutExtension = relative.replace(/\.md$/i, "");
  const format = relative.includes("/") ? options.format : options.format.split("/").pop() || "YYYY-MM-DD";
  const parsed = window.moment(withoutExtension, format, true);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD") : undefined;
}

export function dailyNoteDay(app: App, file: TFile): string | undefined {
  return fileDailyNoteDay(app, file, dailyNoteOptions(app));
}

export function dailyNoteFilePath(app: App, day: string): string {
  const options = dailyNoteOptions(app);
  const date = window.moment(day, "YYYY-MM-DD", true);
  if (!date.isValid()) throw new Error("Choose a valid daily note date.");
  const filename = date.format(options.format);
  return normalizePath(`${options.folder ? `${options.folder}/` : ""}${filename}.md`);
}

export function findDailyNotesForDay(app: App, day: string): TFile[] {
  const options = dailyNoteOptions(app);
  return app.vault.getMarkdownFiles().filter(file => fileDailyNoteDay(app, file, options) === day);
}

export function findDailyNotesInRange(app: App, start: string, end: string): Map<string, TFile[]> {
  const result = new Map<string, TFile[]>();
  const options = dailyNoteOptions(app);
  for (const file of app.vault.getMarkdownFiles()) {
    const day = fileDailyNoteDay(app, file, options);
    if (!day || day < start || day >= end) continue;
    const notes = result.get(day) ?? [];
    notes.push(file);
    result.set(day, notes);
  }
  return result;
}

function applyDailyNoteTemplate(source: string, day: string, filename: string, format: string): string {
  const date = window.moment(day, "YYYY-MM-DD", true);
  const now = window.moment();
  return source
    .replace(/{{\s*date\s*}}/gi, filename)
    .replace(/{{\s*time\s*}}/gi, now.format("HH:mm"))
    .replace(/{{\s*title\s*}}/gi, filename)
    .replace(/{{\s*(date|time)\s*(([+-]\d+)([yqmwdhs]))?\s*(:.+?)?}}/gi,
      (_match, _kind: string, calculation: string, amount: string, unit: moment.unitOfTime.DurationConstructor, outputFormat: string) => {
        const value = date.clone().set({ hour: now.hour(), minute: now.minute(), second: now.second() });
        if (calculation) value.add(Number.parseInt(amount, 10), unit);
        return outputFormat ? value.format(outputFormat.slice(1).trim()) : value.format(format);
      })
    .replace(/{{\s*yesterday\s*}}/gi, date.clone().subtract(1, "day").format(format))
    .replace(/{{\s*tomorrow\s*}}/gi, date.clone().add(1, "day").format(format));
}

async function ensureParentFolders(app: App, path: string): Promise<void> {
  const parts = path.split("/");
  parts.pop();
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) await app.vault.createFolder(current);
  }
}

export async function openOrCreateDailyNote(app: App, day: string): Promise<TFile> {
  const matches = findDailyNotesForDay(app, day);
  if (matches.length > 1) throw new Error(`Multiple daily notes match ${day}.`);
  if (matches.length === 1) return matches[0];

  const options = dailyNoteOptions(app);
  const date = window.moment(day, "YYYY-MM-DD", true);
  if (!date.isValid()) throw new Error("Choose a valid daily note date.");
  const filename = date.format(options.format);
  const path = dailyNoteFilePath(app, day);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) throw new Error(`A note already exists at ${path}, but it is not marked as a daily note.`);

  let template = "";
  if (options.template) {
    const templateFile = app.metadataCache.getFirstLinkpathDest(options.template, "");
    if (!(templateFile instanceof TFile)) throw new Error(`Daily note template not found: ${options.template}`);
    template = await app.vault.cachedRead(templateFile);
  }
  const content = template
    ? applyDailyNoteTemplate(template, day, filename, options.format)
    : `---\ntype: "[[🗓️]]"\n---\n`;
  await ensureParentFolders(app, path);
  const file = await app.vault.create(path, content);
  await app.fileManager.processFrontMatter(file, frontmatter => {
    if (!isDailyNote(frontmatter)) frontmatter.type = "[[🗓️]]";
  });
  return file;
}
