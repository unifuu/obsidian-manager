const SVG_NS = "http://www.w3.org/2000/svg";

export interface RelatedLineRow {
  item: HTMLLIElement;
  button: HTMLButtonElement;
  relatedPaths: ReadonlySet<string>;
  parentPath?: string;
}

export function attachRelatedLines(
  container: HTMLElement, rows: ReadonlyMap<string, RelatedLineRow>
): () => void {
  const document = container.ownerDocument;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.classList.add("manager-devs-related-lines");
  svg.setAttribute("aria-hidden", "true");
  container.appendChild(svg);

  let hovered: string | undefined;
  let focused: string | undefined;
  const links = new Map([...rows.keys()].map(path => [path, new Set<string>()]));
  for (const [path, row] of rows) {
    for (const target of row.relatedPaths) {
      const reverse = links.get(target);
      if (!reverse || target === path || row.parentPath === target || rows.get(target)?.parentPath === path) continue;
      links.get(path)?.add(target);
      reverse.add(path);
    }
  }
  const redraw = () => {
    svg.replaceChildren();
    const activePath = hovered ?? focused;
    if (!activePath) return;
    const active = rows.get(activePath);
    if (!active) return;

    const bounds = svg.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const midpoint = (button: HTMLButtonElement) => {
      const row = button.getBoundingClientRect();
      return row.top + row.height / 2 - bounds.top;
    };
    const positions = [midpoint(active.button)];
    for (const path of links.get(activePath) ?? []) {
      const related = rows.get(path);
      if (related) positions.push(midpoint(related.button));
    }
    if (positions.length === 1) return;

    const track = bounds.width - 4;
    const branches = positions.map(y => `M 1 ${y} H ${track}`).join(" ");
    const line = document.createElementNS(SVG_NS, "path");
    line.setAttribute("d", `M ${track} ${Math.min(...positions)} V ${Math.max(...positions)} ${branches}`);
    svg.appendChild(line);
  };

  for (const [path, { item }] of rows) {
    if (!links.get(path)?.size) continue;
    item.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch") return;
      hovered = path;
      redraw();
    });
    item.addEventListener("pointerleave", () => {
      if (hovered !== path) return;
      hovered = undefined;
      redraw();
    });
    item.addEventListener("focusin", event => {
      if (!(event.target as HTMLElement | null)?.matches(":focus-visible")) return;
      focused = path;
      redraw();
    });
    item.addEventListener("focusout", () => {
      focused = undefined;
      redraw();
    });
  }
  redraw();
  return redraw;
}
