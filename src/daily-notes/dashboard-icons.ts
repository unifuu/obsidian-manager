import { App, Modal, Notice, setIcon } from "obsidian";

export const DASHBOARD_SHORTCUTS = [
  { id: "refresh", label: "Refresh and return to today", icon: "refresh-cw" },
  { id: "dailyNote", label: "Open daily note", icon: "calendar-check" },
  { id: "mediaLibrary", label: "Open Library", icon: "library" },
  { id: "games", label: "Open Games", icon: "gamepad-2" },
  { id: "characters", label: "Open Characters", icon: "manager-character-bow" },
  { id: "devs", label: "Open Devs", icon: "code-2" },
  { id: "books", label: "Open Books", icon: "book-open" },
  { id: "mindsets", label: "Open Mindsets", icon: "heart" },
  { id: "anime", label: "Open Anime", icon: "tv" },
  { id: "movies", label: "Open Movies", icon: "film" },
  { id: "podcasts", label: "Open Podcasts", icon: "headphones" },
  { id: "infras", label: "Open Infras", icon: "cloud" }
] as const;

export type DashboardShortcut = typeof DASHBOARD_SHORTCUTS[number]["id"];
export const DEFAULT_DASHBOARD_SHORTCUTS = DASHBOARD_SHORTCUTS.filter(item => item.id !== "infras" && item.id !== "anime" && item.id !== "movies" && item.id !== "podcasts").map(item => item.id);

export function normalizeDashboardShortcuts(value: unknown): DashboardShortcut[] {
  if (!Array.isArray(value)) return [...DEFAULT_DASHBOARD_SHORTCUTS];
  const valid = value.filter((id): id is DashboardShortcut => DASHBOARD_SHORTCUTS.some(item => item.id === id));
  return [...new Set(valid)];
}

export class DashboardIconsModal extends Modal {
  private readonly enabled: DashboardShortcut[];

  constructor(app: App, selected: readonly DashboardShortcut[], private save: (icons: DashboardShortcut[]) => Promise<void>) {
    super(app);
    this.enabled = [...selected];
  }

  onOpen(): void {
    this.modalEl.addClass("manager-dashboard-icons-modal");
    this.setTitle("Manage Dashboard icons");
    this.contentEl.createEl("p", {
      cls: "setting-item-description",
      text: "Choose which shortcuts appear in the Dashboard header. Use the arrows to change their order."
    });
    const list = this.contentEl.createDiv({ cls: "manager-dashboard-icons-list" });
    let saving = false;
    const render = (focusId?: DashboardShortcut, focusControl = "toggle") => {
      const disabled = DASHBOARD_SHORTCUTS.map(item => item.id).filter(id => !this.enabled.includes(id));
      list.empty();
      let focus: HTMLElement | undefined;
      for (const id of [...this.enabled, ...disabled]) {
        const shortcut = DASHBOARD_SHORTCUTS.find(item => item.id === id);
        if (!shortcut) continue;
        const row = list.createDiv({ cls: "manager-dashboard-icons-row" });
        const name = row.createEl("label", { cls: "manager-dashboard-icons-label" });
        const toggle = name.createEl("input", { type: "checkbox" });
        const icon = name.createSpan({ attr: { "aria-hidden": "true" } });
        setIcon(icon, shortcut.icon);
        name.createSpan({ text: shortcut.label });
        const index = this.enabled.indexOf(id);
        toggle.checked = index !== -1;
        toggle.disabled = saving;
        if (id === focusId) focus = toggle;
        toggle.onchange = () => {
          if (toggle.checked) this.enabled.push(id);
          else if (index !== -1) this.enabled.splice(index, 1);
          render(id);
        };
        for (const [direction, offset, arrow] of [["up", -1, "arrow-up"], ["down", 1, "arrow-down"]] as const) {
          const button = row.createEl("button", { attr: { type: "button", "aria-label": `Move ${shortcut.label} ${direction}` } });
          setIcon(button, arrow);
          const target = index + offset;
          button.disabled = saving || index < 0 || target < 0 || target >= this.enabled.length;
          if (id === focusId && focusControl === direction && !button.disabled) focus = button;
          button.onclick = () => {
            if (button.disabled) return;
            [this.enabled[index], this.enabled[target]] = [this.enabled[target], this.enabled[index]];
            render(id, direction);
          };
        }
      }
      focus?.focus({ preventScroll: true });
    };
    render();
    const actions = this.contentEl.createDiv({ cls: "manager-dashboard-icons-actions" });
    const cancel = actions.createEl("button", { text: "Cancel", attr: { type: "button" } });
    cancel.onclick = () => this.close();
    const save = actions.createEl("button", { text: "Save", cls: "mod-cta", attr: { type: "button" } });
    save.onclick = async () => {
      saving = true;
      save.disabled = cancel.disabled = true;
      render();
      try {
        await this.save([...this.enabled]);
        this.close();
      } catch {
        new Notice("Could not save Dashboard icons.");
        saving = false;
        save.disabled = cancel.disabled = false;
        render();
      }
    };
  }

  onClose(): void { this.contentEl.empty(); }
}
