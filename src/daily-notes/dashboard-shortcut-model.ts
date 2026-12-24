export const DASHBOARD_SHORTCUTS = [
  { id: "refresh", label: "Refresh and return to today", icon: "refresh-cw" },
  { id: "dailyNote", label: "Open daily note", icon: "calendar-check" },
  { id: "mediaLibrary", label: "Open Library", icon: "library" },
  { id: "games", label: "Open Games", icon: "gamepad-2" },
  { id: "devs", label: "Open Devs", icon: "code-2" },
  { id: "books", label: "Open Books", icon: "book-open" },
  { id: "mindsets", label: "Open Mindsets", icon: "heart" }
] as const;

export type DashboardShortcut = typeof DASHBOARD_SHORTCUTS[number]["id"];
export const DEFAULT_DASHBOARD_SHORTCUTS = DASHBOARD_SHORTCUTS.map(item => item.id);

export function normalizeDashboardShortcuts(value: unknown): DashboardShortcut[] {
  if (!Array.isArray(value)) return [...DEFAULT_DASHBOARD_SHORTCUTS];
  const valid = value.filter((id): id is DashboardShortcut => DASHBOARD_SHORTCUTS.some(item => item.id === id));
  return [...new Set(valid)];
}
