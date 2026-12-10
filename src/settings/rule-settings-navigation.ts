import { setIcon } from "obsidian";

export class RuleSettingsNavigation {
  readonly mainEl: HTMLElement;
  private readonly pageEl: HTMLElement;

  constructor(container: HTMLElement) {
    this.mainEl = container.createDiv();
    this.pageEl = container.createDiv({ cls: "manager-settings-subpage" });
    this.pageEl.hidden = true;
  }

  addPage(container: HTMLElement, title: string, description: string, render: (page: HTMLElement) => void): void {
    const entry = container.createEl("button", {
      cls: "setting-item manager-settings-page-link", attr: { type: "button" }
    });
    const info = entry.createSpan({ cls: "setting-item-info" });
    info.createSpan({ cls: "setting-item-name", text: title });
    info.createSpan({ cls: "setting-item-description", text: description });
    setIcon(entry.createSpan({ cls: "manager-settings-chevron", attr: { "aria-hidden": "true" } }), "chevron-right");
    entry.onclick = () => {
      this.pageEl.empty();
      this.mainEl.hidden = true;
      this.pageEl.hidden = false;
      const header = this.pageEl.createDiv({ cls: "manager-settings-subpage-header" });
      const back = header.createEl("button", {
        cls: "clickable-icon", attr: { type: "button", "aria-label": "Back to Manager settings", title: "Back to Manager settings" }
      });
      setIcon(back, "chevron-left");
      header.createEl("h2", { text: title });
      render(this.pageEl);
      back.onclick = () => {
        this.pageEl.hidden = true;
        this.pageEl.empty();
        this.mainEl.hidden = false;
        entry.focus();
      };
      header.scrollIntoView({ block: "start" });
      back.focus({ preventScroll: true });
    };
  }
}
