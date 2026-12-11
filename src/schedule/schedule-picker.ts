import { App, FuzzyMatch, FuzzySuggestModal } from "obsidian";
import type { LibraryItem } from "../media-library/library-model";

const MEDIA_LABELS = { game: "Game", book: "Book", anime: "Anime", movie: "Movie" };

export class SchedulePicker extends FuzzySuggestModal<LibraryItem> {
  constructor(app: App, private items: LibraryItem[], private choose: (item: LibraryItem) => void) {
    super(app);
    this.setPlaceholder("Search Media Library by title or alias…");
    this.emptyStateText = "No matching media items.";
  }

  getItems(): LibraryItem[] { return this.items; }

  getItemText(item: LibraryItem): string { return [item.title, ...item.aliases].join(" "); }

  renderSuggestion({ item }: FuzzyMatch<LibraryItem>, el: HTMLElement): void {
    el.createDiv({ text: item.title });
    el.createDiv({ cls: "suggestion-note", text: `${MEDIA_LABELS[item.kind]} · ${item.path}` });
  }

  onChooseItem(item: LibraryItem): void { this.choose(item); }
}
