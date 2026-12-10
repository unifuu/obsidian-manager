import { App, Component, setIcon } from "obsidian";
import { renderDailyTimeline } from "../timeline/daily-timeline";
import { NoteTimeline } from "../timeline/note-timeline";
import type { TimelineColorOptions } from "../timeline/folder-colors";
import { localDay } from "./today-model";

/** Move by local calendar dates, including across month and DST boundaries. */
export function shiftStreamDay(date: Date, amount: number): Date {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + amount);
  return shifted;
}

export function streamDays(center: Date): Date[] {
  return [-1, 0, 1].map(offset => shiftStreamDay(center, offset));
}

export function renderTimelineStream(
  app: App, root: HTMLElement, scope: Component, center: Date, today: Date,
  notes: NoteTimeline, getCoverField: () => string, shift: (days: number) => void,
  getTimelineColors?: () => TimelineColorOptions
): void {
  const days = streamDays(center);
  const todayKey = localDay(today);
  const names = new Map([
    [localDay(shiftStreamDay(today, -1)), "Yesterday"],
    [todayKey, "Today"],
    [localDay(shiftStreamDay(today, 1)), "Tomorrow"]
  ]);
  const navigation = root.createDiv({ cls: "manager-stream-navigation" });
  const arrow = (amount: number, title: string, icon: string) => {
    const button = navigation.createEl("button", {
      cls: "manager-today-calendar-arrow", attr: { title, "aria-label": title }
    });
    setIcon(button, icon);
    button.onclick = () => shift(amount);
  };
  arrow(-1, "Previous day", "chevron-left");
  const format = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  navigation.createSpan({ cls: "manager-today-muted", text: format(days[0]) + " · " + format(days[2]) });
  arrow(1, "Next day", "chevron-right");

  const columns = root.createDiv({ cls: "manager-stream-columns", attr: { role: "group", "aria-label": "Three-day timeline" } });
  for (const day of days) {
    const key = localDay(day);
    const isToday = key === todayKey;
    const name = names.get(key) ?? day.toLocaleDateString("en-US", { weekday: "long" });
    const column = columns.createEl("section", {
      cls: "manager-stream-column" + (isToday ? " is-today" : ""),
      attr: { "aria-label": name + ", " + key, "data-day": key, ...(isToday ? { "aria-current": "date" } : {}) }
    });
    const header = column.createDiv({ cls: "manager-stream-day-header" });
    header.createEl("h2", { text: name });
    header.createSpan({ cls: "manager-today-muted", text: day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) });
    // Stream uses the saved timeline for each date. Do not fetch Calendar or write
    // schedule snapshots simply because the comparison is opened or shifted.
    renderDailyTimeline(app, column, scope, day, notes, null, getCoverField, getTimelineColors);
  }
  // Keep the center day visible when a narrow pane needs horizontal scrolling.
  if (columns.scrollWidth > columns.clientWidth) {
    columns.scrollLeft = (columns.scrollWidth - columns.clientWidth) / 2;
  }
}
