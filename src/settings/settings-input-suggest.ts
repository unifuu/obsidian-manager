import { AbstractInputSuggest, App, normalizePath, TFile, TextComponent, TFolder } from "obsidian";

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
  const warn = addVaultPathWarning(app, text, "folder");
  const suggest = new SettingsInputSuggest(app, text.inputEl, () => vaultFolderPaths(app));
  suggest.onSelect(folder => {
    text.setValue(folder);
    suggest.close();
    warn(folder);
    onSelect(folder);
  });
}

export function addVaultPathWarning(
  app: App, text: TextComponent, kind: "folder" | "template", emptyWarning = ""
): (value: string) => void {
  const warning = text.inputEl.parentElement?.createSpan({
    cls: "manager-vault-path-warning", attr: { role: "status" }
  });
  const update = (value: string) => {
    const path = value.trim();
    const file = path ? app.vault.getAbstractFileByPath(normalizePath(path)) : null;
    const valid = kind === "folder" ? file instanceof TFolder : file instanceof TFile && file.extension === "md";
    const message = path ? (valid ? "" : kind === "folder" ? "Folder missing" : "Markdown template missing") : emptyWarning;
    if (warning) {
      warning.setText(message);
      warning.hidden = !message;
    }
    text.inputEl.setAttribute("aria-invalid", String(!!message));
  };
  text.inputEl.addEventListener("input", () => update(text.getValue()));
  update(text.getValue());
  return update;
}

export function addVaultTemplateSetting(
  app: App, text: TextComponent, value: string, save: (value: string) => Promise<void>, fallback?: () => Promise<unknown>
): void {
  text.setPlaceholder("Choose a Markdown template").setValue(value);
  const updateWarning = addVaultPathWarning(app, text, "template");
  const fallbackWarning = text.inputEl.parentElement?.createSpan({
    cls: "manager-vault-path-warning", attr: { role: "status" }
  });
  if (fallbackWarning) fallbackWarning.hidden = true;
  let generation = 0;
  const checkFallback = async (path: string) => {
    const request = ++generation;
    if (fallbackWarning) fallbackWarning.hidden = true;
    if (path.trim() || !fallback) return;
    try { await fallback(); }
    catch {
      if (request !== generation || !fallbackWarning) return;
      fallbackWarning.setText("Default template missing. Choose a replacement.");
      fallbackWarning.hidden = false;
    }
  };
  void checkFallback(value);
  text.inputEl.addEventListener("input", () => void checkFallback(text.getValue()));
  const update = (path: string) => {
    updateWarning(path);
    void checkFallback(path);
    void save(path.trim());
  };
  text.onChange(update);
  const suggest = new SettingsInputSuggest(app, text.inputEl, () => app.vault.getMarkdownFiles().map(file => file.path));
  suggest.onSelect(path => {
    text.setValue(path);
    suggest.close();
    update(path);
  });
}
