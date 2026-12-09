import type { Plugin, Workspace, WorkspaceLeaf } from "obsidian";

interface TabState {
  getViewState(): { type: string; state?: { file?: unknown } };
}

export function matchOpenNoteTab<T extends TabState>(
  path: string, tabs: readonly T[], active: T | null, primaryTabs: readonly T[]
): T | undefined {
  const matches = (tab: T | null): tab is T => {
    if (!tab) return false;
    const state = tab.getViewState();
    return state.type === "markdown" && state.state?.file === path;
  };
  if (matches(active)) return active;
  return primaryTabs.find(matches) ?? tabs.find(matches);
}

export function findOpenNoteTab(workspace: Workspace, path: string): WorkspaceLeaf | undefined {
  const tabs: WorkspaceLeaf[] = [];
  const primaryTabs: WorkspaceLeaf[] = [];
  // View state also identifies deferred background tabs that have not loaded.
  workspace.iterateAllLeaves(leaf => { tabs.push(leaf); });
  workspace.iterateRootLeaves(leaf => { primaryTabs.push(leaf); });
  return matchOpenNoteTab(path, tabs, workspace.activeLeaf, primaryTabs);
}

export function fileExplorerNotePath(event: MouseEvent): string | undefined {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.altKey || event.shiftKey) return;
  const target = event.target as Element | null;
  if (!target || typeof target.closest !== "function" || target.closest('[contenteditable="true"]')) return;
  const row = target.closest(".nav-files-container .nav-file-title[data-path]");
  if (!row || row.classList.contains("is-being-renamed")) return;
  const path = row.getAttribute("data-path");
  return path && /\.md$/i.test(path) ? path : undefined;
}

export function registerReuseNoteTabs(plugin: Plugin): void {
  const { workspace } = plugin.app;
  const onClick = (event: MouseEvent) => {
    const path = fileExplorerNotePath(event);
    if (!path) return;
    const existing = findOpenNoteTab(workspace, path);
    if (!existing) return; // Let Obsidian open new notes normally.

    // Intercept before the File Explorer opens into a pinned or different leaf.
    event.preventDefault();
    event.stopImmediatePropagation();
    // Select the tab first: revealLeaf flashes a tab header when it changes the selection.
    workspace.setActiveLeaf(existing, { focus: true });
    const revealed = workspace.revealLeaf(existing);
    void revealed.then(() => {
      // Do not steal focus if the user switched tabs while a deferred note loaded.
      if (workspace.activeLeaf === existing) workspace.setActiveLeaf(existing, { focus: true });
    }).catch(error => console.warn("Manager: could not reveal existing note tab.", error));
  };
  plugin.registerDomEvent(document, "click", onClick, true);
  plugin.registerDomEvent(document, "dblclick", onClick, true);
}
