import { setIcon } from "obsidian";

export const SIDEBAR_FILTER_LIMIT = 5;

export function createSidebarSection(
  sidebar: HTMLElement, title: string, open: boolean, changed: (open: boolean) => void, selected?: string
): HTMLElement {
  const section = sidebar.createEl("details", { cls: "manager-media-sidebar-section" });
  section.open = open;
  const summary = section.createEl("summary");
  setIcon(summary.createSpan({ cls: "manager-media-sidebar-chevron", attr: { "aria-hidden": "true" } }), "chevron-right");
  summary.createSpan({ text: title });
  if (selected) summary.createSpan({ cls: "manager-media-sidebar-selected", text: selected });
  section.ontoggle = () => { if (section.isConnected) changed(section.open); };
  return section.createDiv({ cls: "manager-media-sidebar-options" });
}

export function addSidebarMore(
  container: HTMLElement, label: string, expanded: boolean, toggle: () => void
): void {
  const name = expanded ? `Show fewer ${label}` : `Show more ${label}`;
  const button = container.createEl("button", {
    cls: "manager-devs-category manager-sidebar-more",
    text: expanded ? "Show less" : "…",
    attr: { type: "button", title: name, "aria-label": name, "aria-expanded": String(expanded) }
  });
  button.onclick = () => toggle();
}
