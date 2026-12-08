import { App, Component, prepareFuzzySearch, TFile } from "obsidian";

export function attachJottingLinks(app: App, scope: Component, input: HTMLTextAreaElement, container: HTMLElement, sourcePath: string): () => void {
  const popup = container.createDiv({ cls: "manager-jotting-suggestions", attr: { role: "listbox", "aria-label": "Note suggestions" } });
  popup.hide();
  let matches: TFile[] = [];
  let selected = 0;
  let token: { start: number; end: number; query: string } | undefined;

  const close = () => {
    token = undefined;
    matches = [];
    popup.hide();
  };
  const findToken = () => {
    const end = input.selectionStart;
    if (end < 2 || end !== input.selectionEnd) return;
    const start = input.value.lastIndexOf("[[", end - 2);
    if (start < 0 || input.value[start - 1] === "\\") return;
    const query = input.value.slice(start + 2, end);
    if (/[\[\]\n\r#|]/.test(query)) return;
    return { start, end, query };
  };
  const choose = (file: TFile) => {
    if (!token) return;
    const { start, end } = token;
    const link = "[[" + app.metadataCache.fileToLinktext(file, sourcePath, true) + "]]";
    const replaceEnd = input.value.slice(end, end + 2) === "]]" ? end + 2 : end;
    input.setRangeText(link, start, replaceEnd, "end");
    close();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
  };
  const highlight = () => {
    Array.from(popup.children).forEach((child, index) => {
      child.classList.toggle("is-selected", index === selected);
      child.setAttribute("aria-selected", String(index === selected));
    });
    const option = popup.children[selected] as HTMLElement | undefined;
    if (!option) return;
    const top = option.offsetTop;
    if (top < popup.scrollTop) popup.scrollTop = top;
    else if (top + option.offsetHeight > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = top + option.offsetHeight - popup.clientHeight;
    }
  };
  const refresh = () => {
    if (input.disabled) { close(); return; }
    const next = findToken();
    if (!next) { close(); return; }
    if (token && token.start === next.start && token.end === next.end && token.query === next.query) return;
    token = next;
    const query = token.query.trim();
    const files = app.vault.getMarkdownFiles();
    if (query) {
      const search = prepareFuzzySearch(query);
      matches = files.flatMap(file => {
        const name = search(file.basename);
        const path = search(file.path);
        if (!name && !path) return [];
        return [{ file, score: Math.max(name ? name.score + 1 : -Infinity, path?.score ?? -Infinity) }];
      }).sort((a, b) => b.score - a.score || a.file.basename.localeCompare(b.file.basename)).slice(0, 12).map(item => item.file);
    } else {
      matches = [...files].sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 12);
    }
    selected = 0;
    popup.empty();
    for (const [index, file] of matches.entries()) {
      const option = popup.createDiv({ cls: "manager-jotting-suggestion", attr: { role: "option", "aria-selected": String(index === selected) } });
      option.toggleClass("is-selected", index === selected);
      option.createDiv({ text: file.basename });
      if (file.parent?.path && file.parent.path !== "/") option.createDiv({ cls: "manager-jotting-suggestion-path", text: file.parent.path });
      option.onmousedown = event => event.preventDefault();
      option.onclick = () => choose(file);
    }
    if (matches.length) popup.show();
    else popup.hide();
  };
  scope.registerDomEvent(input, "input", refresh);
  scope.registerDomEvent(input, "click", refresh);
  scope.registerDomEvent(input, "keyup", event => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) refresh();
  });
  scope.registerDomEvent(input, "blur", close);
  scope.registerDomEvent(input, "keydown", event => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || !matches.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selected = (selected + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      highlight();
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      choose(matches[selected]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  scope.register(close);
  return close;
}
