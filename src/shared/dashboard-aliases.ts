import { Notice, setIcon } from "obsidian";

export interface DashboardAliasPreferences {
  get(viewType: string): boolean;
  save(viewType: string, shown: boolean): Promise<void>;
}

export function addDashboardAliasToggle(
  preferences: DashboardAliasPreferences, actions: HTMLElement, dashboard: HTMLElement, viewType: string
): void {
  let shown = preferences.get(viewType);
  const button = actions.createEl("button", {
    attr: { type: "button", title: "Display aliases", "aria-label": "Display aliases" }
  });
  button.addClass("manager-dashboard-alias-toggle");
  setIcon(button, "languages");
  const update = () => {
    button.setAttribute("aria-pressed", String(shown));
    dashboard.toggleClass("manager-dashboard-aliases-hidden", !shown);
  };
  button.onclick = async () => {
    button.disabled = true;
    shown = !shown;
    update();
    try {
      await preferences.save(viewType, shown);
    } catch {
      shown = !shown;
      update();
      new Notice("Could not save alias visibility.");
    } finally {
      button.disabled = false;
    }
  };
  update();
}

export function renderDashboardAliases(identity: HTMLElement, aliases: readonly string[]): void {
  if (!aliases.length) return;
  const label = aliases.join(" · ");
  identity.createSpan({
    cls: "manager-devs-muted manager-devs-note-aliases",
    text: label,
    attr: { title: label }
  });
}
