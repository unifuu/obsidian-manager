import { App, moment, normalizePath, Notice, Plugin, TFile, TFolder, Workspace } from "obsidian";
import { DEVS_FOLDER, devNoteFileName, inDevs } from "./new-note";

interface TemplateSettings {
  folder?: string;
  dateFormat?: string;
  timeFormat?: string;
}

export async function findDevTemplate(app: App, configuredPath: string): Promise<{ template: TFile; settings: TemplateSettings }> {
  const configPath = normalizePath(`${app.vault.configDir}/templates.json`);
  let settings: TemplateSettings = {};
  if (await app.vault.adapter.exists(configPath)) {
    try { settings = JSON.parse(await app.vault.adapter.read(configPath)) ?? {}; }
    catch { /* An explicit template can still be used. */ }
  }
  const paths = configuredPath ? [configuredPath] : typeof settings.folder === "string"
    ? ["💻 Dev.md", "📇 Dev.md", "Dev.md"].map(name => settings.folder ? `${settings.folder}/${name}` : name)
    : [];
  for (const path of paths) {
    const template = app.vault.getAbstractFileByPath(normalizePath(path));
    if (template instanceof TFile && template.extension === "md") return { template, settings };
  }
  throw new Error("Dev template missing. Choose a Dev note template in Manager → Vault folders.");
}

async function devTemplate(app: App, title: string, path: string): Promise<string> {
  const { template, settings } = await findDevTemplate(app, path);
  const now = moment.unix(Date.now() / 1000);
  const source = await app.vault.cachedRead(template);
  return source.replace(/\{\{\s*(title|date|time)(?::([^}]+))?\s*\}\}/g, (_, key: string, format?: string) => {
    if (key === "title") return title;
    const fallback = key === "date" ? settings.dateFormat || "YYYY-MM-DD" : settings.timeFormat || "HH:mm";
    return now.format(format?.trim() || fallback);
  });
}

export function registerDevsLinkCreation(plugin: Plugin, getTemplatePath: () => string = () => ""): void {
  const { app } = plugin;
  const { workspace, vault, metadataCache } = app;
  const original = workspace.openLinkText;
  let active = true;
  const openLink: Workspace["openLinkText"] = async (linktext, sourcePath, newLeaf, openViewState) => {
    if (!active || !sourcePath || !inDevs(sourcePath) || !/\.md$/i.test(sourcePath)
      || metadataCache.getFirstLinkpathDest(linktext, sourcePath)) {
      return original.call(workspace, linktext, sourcePath, newLeaf, openViewState);
    }
    let filename: string;
    try {
      filename = devNoteFileName(linktext);
    } catch {
      return original.call(workspace, linktext, sourcePath, newLeaf, openViewState);
    }
    const folder = vault.getAbstractFileByPath(DEVS_FOLDER);
    if (!(folder instanceof TFolder)) return original.call(workspace, linktext, sourcePath, newLeaf, openViewState);
    const findExisting = () => {
      const existing = metadataCache.getFirstLinkpathDest(linktext, sourcePath)
        ?? folder.children.find(file => file.name.toLocaleLowerCase() === filename.toLocaleLowerCase());
      return existing instanceof TFile ? existing : undefined;
    };
    try {
      let file = findExisting();
      if (!file) {
        const content = await devTemplate(app, filename.slice(0, -3), getTemplatePath());
        file = findExisting();
        if (!file) {
          try {
            file = await vault.create(`${folder.path}/${filename}`, content);
          } catch (cause) {
            file = findExisting();
            if (!file) throw cause;
          }
        }
      }
      await workspace.getLeaf(newLeaf ?? false).openFile(file, openViewState);
    } catch (cause) {
      new Notice(cause instanceof Error ? cause.message : "Could not create the Devs note.");
    }
  };
  workspace.openLinkText = openLink;
  plugin.register(() => {
    active = false;
    if (workspace.openLinkText === openLink) workspace.openLinkText = original;
  });
}
