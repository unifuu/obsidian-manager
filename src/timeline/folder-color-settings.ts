import { App, Setting, TFile, TFolder, TextComponent, Vault } from "obsidian";
import { FolderColorRule, normalizeColorFolder } from "./folder-colors";
import { renderRuleSettingsList } from "../settings/rule-settings-list";
import { addVaultFolderSuggest, SettingsInputSuggest } from "../settings/settings-input-suggest";

interface FolderColorSettings {
  rules: FolderColorRule[];
  getColorsFolder: () => string;
  saveColorsFolder: (folder: string) => Promise<void>;
  saveRules: () => Promise<void>;
}

function addSuggestionInput(
  app: App, text: TextComponent, value: string, label: string, placeholder: string,
  options: () => string[], commit: (value: string) => void
): void {
  text.setPlaceholder(placeholder).setValue(value);
  text.inputEl.setAttribute("aria-label", label);
  const suggest = new SettingsInputSuggest(app, text.inputEl, options);
  suggest.onSelect(option => {
    text.setValue(option);
    suggest.close();
    commit(option);
  });
  text.inputEl.addEventListener("change", () => commit(text.getValue()));
}

function addFolderInput(app: App, text: TextComponent, value: string, label: string, commit: (value: string) => void): void {
  text.setPlaceholder("Choose a vault folder").setValue(value);
  text.inputEl.setAttribute("aria-label", label);
  addVaultFolderSuggest(app, text, input => {
    const path = normalizeColorFolder(input);
    text.setValue(path);
    commit(path);
  });
  text.inputEl.addEventListener("change", () => commit(text.getValue()));
}

export function renderFolderColorSettings(container: HTMLElement, app: App, settings: FolderColorSettings): void {
  const colors = () => {
    const path = settings.getColorsFolder();
    const folder = path ? app.vault.getAbstractFileByPath(path) : null;
    const options: string[] = [];
    if (folder instanceof TFolder) Vault.recurseChildren(folder, file => {
      if (file instanceof TFile && file.extension === "md") options.push(file.path.slice(path.length + 1, -3));
    });
    return options;
  };
  const folderInput = (text: TextComponent, value: string, label: string, commit: (path: string) => void) => {
    addFolderInput(app, text, value, label, input => {
      const path = normalizeColorFolder(input);
      if (input.trim() && !(path && app.vault.getAbstractFileByPath(path) instanceof TFolder)) {
        text.inputEl.setCustomValidity("Choose an existing vault folder.");
        text.inputEl.reportValidity();
        return;
      }
      text.inputEl.setCustomValidity("");
      text.setValue(path);
      commit(path);
    });
    text.inputEl.addEventListener("input", () => text.inputEl.setCustomValidity(""));
  };

  new Setting(container).setName("Colors folder")
    .setDesc("Choose the vault folder that supplies color notes for the rule picker.")
    .addText(text => folderInput(text, settings.getColorsFolder(), "Colors folder", folder => {
      if (folder !== settings.getColorsFolder()) void settings.saveColorsFolder(folder);
    }));
  container.createEl("p", {
    cls: "setting-item-description",
    text: "Set a color or emoji for notes in a folder and its subfolders. Enter a color note name or a CSS color. Refresh the dashboard to apply changes."
  });
  renderRuleSettingsList(container, settings.rules, {
    empty: "No folder rules added.",
    create: () => ({ folder: "", color: "", emoji: "" }),
    save: settings.saveRules,
    render: (setting, rule, index) => {
      setting
        .setClass("manager-timeline-folder-rule")
        .addText(text => folderInput(text, rule.folder, `Folder for rule ${index + 1}`, folder => {
          if (folder === rule.folder) return;
          rule.folder = folder;
          void settings.saveRules();
        }))
        .addText(text => addSuggestionInput(app, text, rule.color, `Color for rule ${index + 1}`,
          "Color note or CSS color", colors, value => {
            const color = value.trim();
            if (color === rule.color) return;
            rule.color = color;
            void settings.saveRules();
          }))
        .addText(text => {
          text.setPlaceholder("Emoji").setValue(rule.emoji ?? "");
          text.inputEl.classList.add("manager-timeline-folder-emoji");
          text.inputEl.setAttribute("aria-label", `Emoji for rule ${index + 1}`);
          text.inputEl.addEventListener("change", () => {
            const emoji = text.getValue().trim();
            text.setValue(emoji);
            if (emoji === (rule.emoji ?? "")) return;
            rule.emoji = emoji;
            void settings.saveRules();
          });
        });
    }
  });
}
