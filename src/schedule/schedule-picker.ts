import { App, FuzzyMatch, FuzzySuggestModal } from "obsidian";

import { renderScheduleArtwork } from "./schedule-artwork";

export interface SchedulePickerItem {
  path: string;
  title: string;
  aliases: string[];
  cover: string | null;
  banner: string | null;
}

export class SchedulePicker extends FuzzySuggestModal<SchedulePickerItem> {
  constructor(app: App, private items: SchedulePickerItem[], private choose: (item: SchedulePickerItem) => void) {
    super(app);
    this.setPlaceholder("Search in-progress media by title or alias…");
    this.emptyStateText = "No matching in-progress items.";
    this.resultContainerEl.addClass("obsidian-eve-progress-plan-group", "manager-schedule-picker-results");
  }

  getItems(): SchedulePickerItem[] { return this.items; }

  getItemText(item: SchedulePickerItem): string { return [item.title, ...item.aliases].join(" "); }

  renderSuggestion({ item }: FuzzyMatch<SchedulePickerItem>, el: HTMLElement): void {
    el.addClass("obsidian-eve-progress-plan-row");
    el.setAttribute("title", item.path);
    const coverClass = "obsidian-eve-progress-plan-cover";
    // Portrait cover first; the horizontal banner is only a fallback.
    renderScheduleArtwork(el, coverClass, item.cover, item.banner, undefined, () => {
      const title = el.querySelector(".manager-schedule-picker-title");
      const placeholder = el.createSpan({ cls: coverClass + " is-missing" });
      if (title) el.insertBefore(placeholder, title);
    });
    el.createSpan({ text: item.title, cls: "manager-schedule-picker-title" });
  }

  onChooseItem(item: SchedulePickerItem): void { this.choose(item); }
}
