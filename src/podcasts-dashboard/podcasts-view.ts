import type { DashboardAliasPreferences } from "../shared/dashboard-aliases";
import { Plugin, TFolder } from "obsidian";
import { registerNoteDashboard } from "../devs-dashboard/devs-view";

export const DEFAULT_PODCASTS_FOLDER = "🎧 Podcasts";

export function registerPodcastsDashboard(plugin: Plugin, getFolder: () => string, aliasPreferences: DashboardAliasPreferences, settingsReady: Promise<void>): () => Promise<void> {
  return registerNoteDashboard(plugin, {
    viewType: "manager-podcasts",
    title: "Podcasts",
    singular: "podcast",
    icon: "headphones",
    noteType: "[[🎧]]",
    folder: () => {
      const folder = getFolder();
      if (folder === DEFAULT_PODCASTS_FOLDER && !(plugin.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
        if (plugin.app.vault.getAbstractFileByPath("Podcasts") instanceof TFolder) return "Podcasts";
      }
      return folder;
    }
  }, "open-podcasts-dashboard", aliasPreferences, settingsReady);
}
