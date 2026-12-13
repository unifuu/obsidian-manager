import { App, FuzzyMatch, FuzzySuggestModal } from "obsidian";
import type { LibraryItem } from "../media-library/library-model";

export type SchedulePickerItem = LibraryItem & { cover: string | null };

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
    if (item.cover) {
      const image = el.createEl("img", { cls: coverClass, attr: { src: item.cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.onerror = () => image.replaceWith(el.createSpan({ cls: coverClass + " is-missing" }));
    } else {
      el.createSpan({ cls: coverClass + " is-missing" });
    }
    el.createSpan({ text: item.title, cls: "manager-schedule-picker-title" });
  }

  onChooseItem(item: SchedulePickerItem): void { this.choose(item); }
}
