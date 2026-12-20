import type { TimelineReminderRow } from "../timeline/timeline-reminder-row";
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

const DAYS_PER_BATCH = 7;

export function renderTimelineStream(
  app: App, root: HTMLElement, scope: Component, latest: Date, today: Date,
  notes: NoteTimeline, getCoverField: () => string, shift: (days: number) => void,
  getTimelineColors?: () => TimelineColorOptions, reminder?: TimelineReminderRow, openFocusReview?: () => void
): void {
  let earliest = shiftStreamDay(latest, 1 - DAYS_PER_BATCH);
  const todayKey = localDay(today);
  const names = new Map([
    [localDay(shiftStreamDay(today, -1)), "Yesterday"],
    [todayKey, "Today"],
    [localDay(shiftStreamDay(today, 1)), "Tomorrow"]
  ]);
  const toolbar = root.createDiv({ cls: "manager-stream-navigation manager-today-section-header" });
  const title = toolbar.createEl("h2", { cls: "manager-dashboard-heading" });
  setIcon(title.createSpan({ cls: "manager-dashboard-heading-icon", attr: { "aria-hidden": "true" } }), "history");
  title.createSpan({ text: "Timeline" });
  const actions = toolbar.createDiv({ cls: "manager-stream-actions manager-today-actions" });
  if (openFocusReview) {
    actions.createEl("button", { text: "Focus review", attr: { type: "button" } }).onclick = openFocusReview;
  }
  const navigation = actions.createDiv({ cls: "manager-stream-day-controls", attr: { role: "group", "aria-label": "Navigate timeline days" } });
  const arrow = (amount: number, title: string, icon: string) => {
    const button = navigation.createEl("button", {
      cls: "manager-today-calendar-arrow", attr: { type: "button", title, "aria-label": title }
    });
    setIcon(button, icon);
    button.onclick = () => shift(amount);
  };
  arrow(-1, "Previous day", "chevron-left");
  navigation.createSpan({
    cls: "manager-stream-date", text: latest.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  });
  arrow(1, "Next day", "chevron-right");

  const columns = root.createDiv({ cls: "manager-stream-columns", attr: { role: "region", "aria-label": "Scrollable daily timelines", tabindex: "0" } });
  const renderDay = (day: Date): HTMLElement => {
    const key = localDay(day);
    const isToday = key === todayKey;
    const name = names.get(key) ?? day.toLocaleDateString("en-US", { weekday: "long" });
    const column = columns.createEl("section", {
      cls: "manager-stream-column" + (isToday ? " is-today" : ""),
      attr: { "aria-label": name + ", " + key, "data-day": key, ...(isToday ? { "aria-current": "date" } : {}) }
    });
    const header = column.createDiv({ cls: "manager-stream-day-header" });
    header.createEl("h2", { text: name });
    header.createSpan({ cls: "manager-today-muted", text: day.toLocaleDateString("en-US", { month: "short", day: "numeric" }) });
    // Stream uses the saved timeline for each date. Do not fetch Calendar or write
    // schedule snapshots simply because the comparison is opened or shifted.
    renderDailyTimeline(app, column, scope, day, notes, null, getCoverField, getTimelineColors, undefined, undefined, reminder);
    return column;
  };
  for (let offset = 0; offset < DAYS_PER_BATCH; offset++) {
    renderDay(shiftStreamDay(earliest, offset));
  }
  columns.scrollLeft = columns.scrollWidth;
  columns.onscroll = () => {
    if (columns.scrollLeft > 0 || columns.clientWidth === 0) return;
    const previousWidth = columns.scrollWidth;
    earliest = shiftStreamDay(earliest, -DAYS_PER_BATCH);
    const older = Array.from({ length: DAYS_PER_BATCH }, (_, offset) => renderDay(shiftStreamDay(earliest, offset)));
    columns.prepend(...older);
    columns.scrollLeft = columns.scrollWidth - previousWidth;
  };
}
