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

export function findDailyNotesForDay(app: App, day: string): TFile[] {
  const options = dailyNoteOptions(app);
  const filenameFormat = options.format.split("/").pop() || "YYYY-MM-DD";
  return app.vault.getMarkdownFiles().filter(file => {
    if (!isDailyNote(app.metadataCache.getFileCache(file)?.frontmatter ?? {})) return false;
    if (file.basename === day) return true;
  const parsed = window.moment(file.basename, filenameFormat, true);
    return parsed.isValid() && parsed.format("YYYY-MM-DD") === day;
  });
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
  const path = normalizePath(`${options.folder ? `${options.folder}/` : ""}${filename}.md`);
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
