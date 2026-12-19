import { App, moment, normalizePath, Notice, Plugin, TFile, TFolder, Workspace } from "obsidian";
import { DEVS_FOLDER, devNoteFileName, inDevs } from "./new-note";

interface TemplateSettings {
  folder?: string;
  dateFormat?: string;
  timeFormat?: string;
}

async function devTemplate(app: App, title: string): Promise<string> {
  const configPath = normalizePath(`${app.vault.configDir}/templates.json`);
  if (!(await app.vault.adapter.exists(configPath))) {
    throw new Error("Set the template folder in Obsidian’s Templates settings.");
  }
  const settings: TemplateSettings = JSON.parse(await app.vault.adapter.read(configPath));
  if (typeof settings?.folder !== "string") {
    throw new Error("Set the template folder in Obsidian’s Templates settings.");
  }
  for (const name of ["📇 Dev.md", "Dev.md"]) {
    const path = settings.folder ? `${settings.folder}/${name}` : name;
    const template = app.vault.getAbstractFileByPath(normalizePath(path));
    if (!(template instanceof TFile)) continue;
    const now = moment.unix(Date.now() / 1000);
    const source = await app.vault.cachedRead(template);
    return source.replace(/\{\{\s*(title|date|time)(?::([^}]+))?\s*\}\}/g, (_, key: string, format?: string) => {
      if (key === "title") return title;
      const fallback = key === "date" ? settings.dateFormat || "YYYY-MM-DD" : settings.timeFormat || "HH:mm";
      return now.format(format?.trim() || fallback);
    });
  }
  throw new Error("Add a Dev note to the folder configured in Obsidian’s Templates settings.");
}

export function registerDevsLinkCreation(plugin: Plugin): void {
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
        const content = await devTemplate(app, filename.slice(0, -3));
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
