import { setIcon } from "obsidian";
import { LibraryItem, STATUS_LABELS } from "./library-model";

interface ShowcaseOptions {
  items: LibraryItem[];
  selectedPath?: string;
  cover: (item: LibraryItem) => string | undefined;
  bindActions: (element: HTMLElement, item: LibraryItem) => void;
  onSelect: (path: string) => void;
}

/** Native horizontal scrolling provides touch and trackpad navigation. */
export function renderShowcase(parent: HTMLElement, options: ShowcaseOptions): void {
  const { items } = options;
  const panel = parent.createDiv({ cls: "manager-showcase" });
  const stage = panel.createDiv({ cls: "manager-showcase-stage", attr: { tabindex: "0", role: "region", "aria-label": "Game showcase. Use left and right arrow keys to browse." } });
  const cards = items.map((item) => {
    const card = stage.createDiv({ cls: "manager-showcase-cover", attr: { role: "button", tabindex: "-1", "aria-label": `Open ${item.title}`, title: item.title } });
    const cover = options.cover(item);
    const fallback = () => { card.empty(); setIcon(card.createDiv({ cls: "manager-library-cover-placeholder" }), "gamepad-2"); };
    if (cover) {
      const img = card.createEl("img", { attr: { src: cover, alt: "", draggable: "false", loading: "lazy", referrerpolicy: "no-referrer" } });
      img.addEventListener("error", fallback, { once: true });
    } else fallback();
    options.bindActions(card, item);
    return card;
  });
  const footer = panel.createDiv({ cls: "manager-showcase-footer" });
  const previous = footer.createEl("button", { attr: { "aria-label": "Previous game", title: "Previous game" } });
  setIcon(previous, "chevron-left");
  const details = footer.createDiv({ cls: "manager-showcase-details", attr: { "aria-live": "polite" } });
  const position = details.createDiv({ cls: "manager-library-muted" });
  const title = details.createDiv({ cls: "manager-showcase-title" });
  const metadata = details.createDiv({ cls: "manager-library-muted" });
  const next = footer.createEl("button", { attr: { "aria-label": "Next game", title: "Next game" } });
  setIcon(next, "chevron-right");
  const slider = panel.createEl("input", { cls: "manager-showcase-slider", attr: { type: "range", min: "0", max: String(items.length - 1), step: "1", "aria-label": "Browse games" } });
  let selected = Math.max(0, items.findIndex((item) => item.path === options.selectedPath));
  const center = (index: number) => cards[index].offsetLeft + cards[index].offsetWidth / 2 - stage.clientWidth / 2;
  const update = (index: number) => {
    selected = index;
    const item = items[index];
    cards.forEach((card, i) => {
      card.toggleClass("is-selected", i === index);
      card.toggleClass("is-before", i < index);
      card.toggleClass("is-after", i > index);
      card.tabIndex = i === index ? 0 : -1;
    });
    position.setText(`${index + 1} / ${items.length}`);
    title.setText(item.title);
    metadata.setText([item.platforms.join(" · "), STATUS_LABELS[item.status], item.finished ? `Finished ${item.finished}` : undefined].filter(Boolean).join(" · "));
    previous.disabled = index === 0;
    next.disabled = index === items.length - 1;
    slider.value = String(index);
    options.onSelect(item.path);
  };
  const go = (index: number, behavior: ScrollBehavior = "smooth") => {
    index = Math.max(0, Math.min(items.length - 1, index));
    update(index);
    stage.scrollTo({ left: center(index), behavior: stage.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : behavior });
  };
  previous.addEventListener("click", () => go(selected - 1));
  next.addEventListener("click", () => go(selected + 1));
  slider.addEventListener("input", () => go(Number(slider.value), "instant"));
  stage.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const wasCard = cards.some((card) => card === event.target);
    go(selected + (event.key === "ArrowLeft" ? -1 : 1));
    if (wasCard) cards[selected].focus({ preventScroll: true });
  });
  stage.addEventListener("scroll", () => {
    const step = cards.length > 1 ? center(1) - center(0) : 1;
    const index = Math.max(0, Math.min(items.length - 1, Math.round((stage.scrollLeft - center(0)) / (step || 1))));
    if (index !== selected) update(index);
  }, { passive: true });

  // Mouse dragging supplements native touch scrolling. Suppress the click
  // following a drag so browsing never opens an unrelated note.
  let drag: { x: number; scroll: number; moved: boolean } | undefined;
  let suppressClick = false;
  stage.addEventListener("pointerdown", (event) => {
    suppressClick = false;
    if (event.pointerType === "mouse" && event.button === 0) drag = { x: event.clientX, scroll: stage.scrollLeft, moved: false };
  });
  stage.addEventListener("pointermove", (event) => {
    if (!drag || !(event.buttons & 1)) return;
    if (!drag.moved && Math.abs(event.clientX - drag.x) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      stage.setPointerCapture(event.pointerId);
      stage.addClass("is-dragging");
    }
    stage.scrollLeft = drag.scroll - (event.clientX - drag.x);
  });
  const finishDrag = () => {
    if (drag?.moved) {
      suppressClick = true;
      stage.removeClass("is-dragging");
      go(selected);
    }
    drag = undefined;
  };
  stage.addEventListener("pointerup", finishDrag);
  stage.addEventListener("pointercancel", finishDrag);
  stage.addEventListener("lostpointercapture", finishDrag);
  stage.addEventListener("click", (event) => {
    if (suppressClick) { event.preventDefault(); event.stopPropagation(); suppressClick = false; }
  }, true);
  if (items.length > 1) {
    const win = stage.ownerDocument.defaultView!;
    let playing = !win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const toggle = footer.createEl("button", { text: playing ? "Pause" : "Play" });
    toggle.addEventListener("click", () => {
      playing = !playing;
      toggle.setText(playing ? "Pause" : "Play");
    });
    const advance = () => {
      if (!stage.isConnected) return;
      if (playing && !drag && !stage.ownerDocument.hidden && stage.getClientRects().length && !stage.matches(":active") && !stage.contains(stage.ownerDocument.activeElement)) {
        go((selected + 1) % items.length);
      }
      win.setTimeout(advance, 5000);
    };
    win.setTimeout(advance, 5000);
  }
  update(selected);
  stage.ownerDocument.defaultView?.requestAnimationFrame(() => {
    if (stage.isConnected) go(selected, "instant");
  });
}
