import { Plugin } from "obsidian";

const TOOLTIP_ATTRIBUTES = ["title", "data-tooltip", "data-tooltip-position", "data-tooltip-delay"] as const;
const TOOLTIP_SELECTOR = TOOLTIP_ATTRIBUTES.map(attribute => `[${attribute}]`).join(",");
let nextAccessibleLabelId = 0;

function removeTooltipAttributes(element: Element): void {
  for (const attribute of TOOLTIP_ATTRIBUTES) element.removeAttribute(attribute);
}

function moveAccessibleName(element: Element): void {
  const accessibleName = element.getAttribute("aria-label");
  if (!accessibleName) return;
  const idAttribute = "data-manager-accessible-name-id";
  let labelId = element.getAttribute(idAttribute);
  let label = labelId ? element.ownerDocument.getElementById(labelId) : null;
  if (!label) {
    labelId = `manager-accessible-name-${++nextAccessibleLabelId}`;
    label = element.ownerDocument.createElement("span");
    label.id = labelId;
    label.className = "manager-dashboard-screen-reader-only";
    const parent = element.parentElement;
    if (parent) parent.insertBefore(label, element.nextSibling);
    else element.appendChild(label);
    element.setAttribute(idAttribute, labelId);
  }
  label.textContent = accessibleName;
  const targetId = label.id;
  const labelledBy = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  if (!labelledBy.includes(targetId)) labelledBy.push(targetId);
  element.setAttribute("aria-labelledby", labelledBy.join(" "));
  element.removeAttribute("aria-label");
}

function isTooltipButton(element: Element): boolean {
  return element.matches("button, [role='button'], .clickable-icon");
}

function clearNonButtonTooltip(element: Element): void {
  if (isTooltipButton(element)) {
    // Obsidian already renders a tooltip for labeled buttons.
    if (element.hasAttribute("aria-label") || element.hasAttribute("data-tooltip")) {
      element.removeAttribute("title");
    }
    return;
  }
  removeTooltipAttributes(element);
  moveAccessibleName(element);
}

export function disableDashboardTooltips(root: HTMLElement): () => void {
  const clear = (element: Element) => {
    clearNonButtonTooltip(element);
    element.querySelectorAll(`${TOOLTIP_SELECTOR},[aria-label]`).forEach(child => {
      clearNonButtonTooltip(child);
    });
  };
  clear(root);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element) {
        clearNonButtonTooltip(record.target);
      }
      for (const node of Array.from(record.addedNodes)) if (node instanceof Element) clear(node);
    }
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: [...TOOLTIP_ATTRIBUTES, "aria-label"] });
  return () => observer.disconnect();
}

function isManagerElement(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (Array.from(current.classList).some(name => name.startsWith("manager-") || name.startsWith("obsidian-eve-"))) return true;
    current = current.parentElement;
  }
  return false;
}

/** Disable hover pop-outs on Manager views, dialogs, settings, and dynamic UI. */
export function disableManagerTooltips(): () => void {
  const body = document.body;
  const clear = (element: Element): void => {
    if (isManagerElement(element)) {
      clearNonButtonTooltip(element);
    }
    element.querySelectorAll(`${TOOLTIP_SELECTOR},[aria-label]`).forEach(child => {
      if (!isManagerElement(child)) return;
      clearNonButtonTooltip(child);
    });
  };
  clear(body);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element && isManagerElement(record.target)) {
        clearNonButtonTooltip(record.target);
      }
      for (const node of Array.from(record.addedNodes)) if (node instanceof Element) clear(node);
    }
  });
  observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: [...TOOLTIP_ATTRIBUTES, "aria-label"] });
  return () => observer.disconnect();
}

export function addDashboardRibbonIcon(
  plugin: Plugin, icon: Parameters<Plugin["addRibbonIcon"]>[0], accessibleName: string,
  callback: (event: MouseEvent) => unknown
): HTMLElement {
  return plugin.addRibbonIcon(icon, accessibleName, callback);
}
