import { AbstractInputSuggest, App, TextComponent, TFolder } from "obsidian";

export function filterSettingOptions(options: string[], query: string): string[] {
  const search = query.trim().toLowerCase();
  return options.filter(option => option.toLowerCase().includes(search)).sort((a, b) => a.localeCompare(b));
}

export class SettingsInputSuggest extends AbstractInputSuggest<string> {
  constructor(app: App, input: HTMLInputElement, private options: () => string[]) {
    super(app, input);
    this.limit = Number.POSITIVE_INFINITY;
  }

  protected getSuggestions(query: string): string[] { return filterSettingOptions(this.options(), query); }
  renderSuggestion(option: string, el: HTMLElement): void { el.setText(option); }
}

/** Lists selectable vault-relative folders without exposing the local vault path. */
export function vaultFolderPaths(app: App): string[] {
  return app.vault.getAllLoadedFiles()
    .filter((file): file is TFolder => file instanceof TFolder && !file.isRoot())
    .map(folder => folder.path);
}

/** Adds the shared vault-folder picker while preserving support for typed paths. */
export function addVaultFolderSuggest(app: App, text: TextComponent, onSelect: (folder: string) => void): void {
  const suggest = new SettingsInputSuggest(app, text.inputEl, () => vaultFolderPaths(app));
  suggest.onSelect(folder => {
    text.setValue(folder);
    suggest.close();
    onSelect(folder);
  });
}
