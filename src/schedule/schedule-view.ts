import { ItemView, Notice, Plugin, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import { localDate } from "../media-library/matching";
import { MEDIA_ORDER, toLibraryMedia } from "../media-library/library-model";
import { coverUrl, MediaFolderSetting, mediaNotes } from "../media-library/library-notes";
import { ScheduleDatesModal } from "./schedule-dates-modal";
import { DAYS_PER_WEEK, scheduleDate, scheduleDayOffset, scheduleSpans, scheduleWeekStart, ScheduleItem, ScheduleLane, SchedulePeriod, ScheduleSpan, shiftScheduleDate, toScheduleItem } from "./schedule-model";
import { SchedulePicker, SchedulePickerItem } from "./schedule-picker";
import type { TimelineColorOptions } from "../timeline/folder-colors";
import { resolveNoteColor } from "../timeline/timeline-cover";

const VIEW_TYPE = "manager-schedule";
const ICON = "calendar-range";
const LANES: Array<{ id: ScheduleLane; label: string; icon: string }> = [
  { id: "games", label: "Games", icon: "gamepad-2" },
  { id: "books", label: "Books", icon: "book-open" },
  { id: "anime", label: "Anime", icon: "tv" },
  { id: "movies", label: "Movies", icon: "film" }
];
const WEEK_LABEL = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const DAY_WIDTH = 32;
const WEEK_WIDTH = DAYS_PER_WEEK * DAY_WIDTH;
const BUFFER_WEEKS = 12;
const WEEKS = BUFFER_WEEKS * 2 + 1;
const DAYS = WEEKS * DAYS_PER_WEEK;

class ScheduleView extends ItemView {
  icon = ICON;
  private week = scheduleWeekStart(localDate(new Date()));
  private weekOffset = 0;
  private lanes = new Set<ScheduleLane>(LANES.map(lane => lane.id));
  private items = new Map<string, ScheduleItem>();
  private refreshTimer: number | undefined;
  private scrollObserver?: ResizeObserver;
  private active = false;

  constructor(
    leaf: WorkspaceLeaf, private getFolder: MediaFolderSetting, private getCoverField: () => string,
    private getTimelineColors: () => TimelineColorOptions
  ) { super(leaf); }

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Schedule"; }

  async onOpen(): Promise<void> {
    this.active = true;
    this.contentEl.addClass("manager-schedule");
    this.reload();
    this.registerEvent(this.app.metadataCache.on("changed", (file, _data, cache) => {
      if (this.items.has(file.path) || toScheduleItem(file.path, file.basename, cache.frontmatter ?? {})) this.queueReload();
    }));
    this.registerEvent(this.app.vault.on("delete", file => this.refreshMovedItems(file.path)));
    this.registerEvent(this.app.vault.on("rename", (_file, oldPath) => this.refreshMovedItems(oldPath)));
  }

  async onClose(): Promise<void> {
    this.active = false;
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    this.scrollObserver?.disconnect();
    this.items.clear();
    this.contentEl.empty();
  }

  private refreshMovedItems(path: string): void {
    if ([...this.items.keys()].some(itemPath => itemPath === path || itemPath.startsWith(`${path}/`))) this.queueReload();
  }

  private queueReload(): void {
    if (!this.active) return;
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = undefined;
      this.reload();
    }, 150);
  }

  private reload(): void {
    this.items.clear();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const properties = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
      const item = toScheduleItem(file.path, file.basename, properties);
      if (item) {
        item.cover = coverUrl(this.app, file, properties[this.getCoverField()]) ?? undefined;
        this.items.set(item.path, item);
      }
    }
    this.draw();
  }

  private draw(): void {
    this.scrollObserver?.disconnect();
    this.contentEl.empty();
    const header = this.contentEl.createDiv({ cls: "manager-schedule-header" });
    const heading = header.createEl("h2", { cls: "manager-schedule-title", attr: { "aria-label": "Schedule", title: "Schedule" } });
    setIcon(heading.createSpan({ attr: { "aria-hidden": "true" } }), ICON);
    const actions = header.createDiv({ cls: "manager-schedule-actions" });
    const add = actions.createEl("button", { text: "Manage schedule", cls: "mod-cta" });
    add.onclick = () => this.chooseMedia();
    const refresh = actions.createEl("button", { attr: { "aria-label": "Refresh schedule", title: "Refresh schedule" } });
    setIcon(refresh, "refresh-cw");
    refresh.onclick = () => this.reload();

    const today = localDate(new Date());
    const controls = this.contentEl.createDiv({ cls: "manager-schedule-controls" });
    const previous = controls.createEl("button", { attr: { "aria-label": "Previous week", title: "Previous week" } });
    setIcon(previous, "chevron-left");
    const date = controls.createEl("input", { type: "date", value: this.week, attr: { "aria-label": "Week starting on" } });
    const next = controls.createEl("button", { attr: { "aria-label": "Next week", title: "Next week" } });
    setIcon(next, "chevron-right");
    const todayButton = controls.createEl("button", { text: "Today" });

    const filters = this.contentEl.createDiv({ cls: "manager-schedule-filters", attr: { "aria-label": "Schedule lanes" } });
    for (const lane of LANES) {
      const filter = filters.createEl("button", { text: lane.label, attr: { "aria-pressed": String(this.lanes.has(lane.id)) } });
      filter.toggleClass("is-active", this.lanes.has(lane.id));
      filter.onclick = () => {
        if (this.lanes.has(lane.id)) this.lanes.delete(lane.id); else this.lanes.add(lane.id);
        this.draw();
      };
    }

    const firstDate = shiftScheduleDate(this.week, -BUFFER_WEEKS * DAYS_PER_WEEK);
    const scroller = this.contentEl.createDiv({
      cls: "manager-schedule-scroll",
      attr: { tabindex: "0", role: "region", "aria-label": "Schedule timeline", dir: "ltr" }
    });
    const board = scroller.createDiv({ cls: "manager-schedule-board" });
    board.style.setProperty("--manager-schedule-days", String(DAYS));
    board.style.setProperty("--manager-schedule-day-width", `${DAY_WIDTH}px`);
    this.renderAxis(board, firstDate, today);
    const spans = scheduleSpans([...this.items.values()], firstDate, DAYS);
    for (const lane of LANES) {
      if (this.lanes.has(lane.id)) this.renderLane(board, lane, spans.get(lane.id) ?? []);
    }
    this.renderTodayLine(board, firstDate, today);
    const restoreScroll = () => {
      scroller.scrollLeft = scheduleDayOffset(firstDate, this.week) * DAY_WIDTH + this.weekOffset;
    };
    let visible = scroller.clientWidth > 0;
    if (visible) restoreScroll();
    // A background tab can redraw while it has no layout and cannot be scrolled.
    this.scrollObserver = new ResizeObserver(() => {
      if (!scroller.isConnected) return;
      const wasVisible = visible;
      visible = scroller.clientWidth > 0;
      if (visible && !wasVisible) restoreScroll();
    });
    this.scrollObserver.observe(scroller);
    scroller.onscroll = () => {
      if (!scroller.isConnected || !visible || scroller.clientWidth === 0) return;
      const offset = Math.max(0, scroller.scrollLeft);
      const weekIndex = Math.floor(offset / WEEK_WIDTH);
      this.week = shiftScheduleDate(firstDate, weekIndex * DAYS_PER_WEEK);
      this.weekOffset = offset - weekIndex * WEEK_WIDTH;
      date.value = this.week;
      // Recenter at either end so the timeline can keep scrolling in both directions.
      const maxOffset = scroller.scrollWidth - scroller.clientWidth;
      if (maxOffset > (BUFFER_WEEKS + 1) * WEEK_WIDTH && (weekIndex === 0 || maxOffset - offset < DAY_WIDTH)) this.draw();
    };

    const showWeek = (value: string, revealDate = false): void => {
      const week = scheduleWeekStart(value);
      const column = scheduleDayOffset(firstDate, week);
      this.week = week;
      this.weekOffset = revealDate ? scheduleDayOffset(week, value) * DAY_WIDTH : 0;
      date.value = week;
      if (column < DAYS_PER_WEEK || column >= DAYS - DAYS_PER_WEEK) this.draw();
      else restoreScroll();
    };
    previous.onclick = () => showWeek(shiftScheduleDate(this.week, -DAYS_PER_WEEK));
    next.onclick = () => showWeek(shiftScheduleDate(this.week, DAYS_PER_WEEK));
    todayButton.onclick = () => showWeek(localDate(new Date()), true);
    date.onchange = () => {
      const selected = scheduleDate(date.value);
      if (selected) showWeek(selected);
      else date.value = this.week;
    };
    if (!this.items.size) {
      this.contentEl.createDiv({ cls: "manager-schedule-empty", text: "No scheduled notes yet. Choose Manage schedule to set dates for a media item." });
    }
  }

  private renderAxis(board: HTMLElement, firstDate: string, today: string): void {
    const row = board.createDiv({ cls: "manager-schedule-day-header" });
    row.createDiv({ cls: "manager-schedule-lane-label" });
    const axis = row.createDiv({ cls: "manager-schedule-days manager-schedule-axis" });
    for (let day = 0; day < DAYS; day++) {
      const value = shiftScheduleDate(firstDate, day);
      if (day % DAYS_PER_WEEK === 0) {
        const week = axis.createDiv({ cls: "manager-schedule-week-label", text: WEEK_LABEL.format(new Date(`${value}T00:00:00Z`)) });
        week.style.setProperty("grid-column", `${day + 1} / span ${DAYS_PER_WEEK}`);
      }
      const cell = axis.createEl("time", { attr: { datetime: value, title: value } });
      cell.style.setProperty("grid-column", String(day + 1));
      if (value === today) cell.setAttribute("aria-current", "date");
      cell.createSpan({ text: String(Number(value.slice(-2))) });
      cell.createSpan({ cls: "manager-schedule-date-dot", attr: { "aria-hidden": "true" } });
    }
  }

  private renderTodayLine(board: HTMLElement, firstDate: string, today: string): void {
    const column = scheduleDayOffset(firstDate, today);
    if (column < 0 || column >= DAYS) return;
    const overlay = board.createDiv({ cls: "manager-schedule-days manager-schedule-today-overlay", attr: { "aria-hidden": "true" } });
    const line = overlay.createDiv({ cls: "manager-schedule-today-line" });
    line.style.setProperty("grid-column", String(column + 1));
  }

  private renderLane(board: HTMLElement, lane: typeof LANES[number], spans: ScheduleSpan[]): void {
    const row = board.createDiv({ cls: "manager-schedule-lane" });
    const label = row.createDiv({ cls: "manager-schedule-lane-label", attr: { role: "img", "aria-label": lane.label, title: lane.label } });
    setIcon(label.createSpan(), lane.icon);
    const track = row.createDiv({ cls: "manager-schedule-days manager-schedule-track" });
    for (const span of spans) this.renderSpan(track, span);
  }

  private renderSpan(track: HTMLElement, span: ScheduleSpan): void {
    const { item, period } = span;
    const bar = track.createDiv({ cls: "manager-schedule-span" });
    bar.style.setProperty("grid-column", `${span.firstDay + 1} / ${span.lastDay + 2}`);
    bar.style.setProperty("grid-row", String(span.row));
    bar.toggleClass("is-multi-day", period.target !== undefined && period.target > period.start);
    bar.toggleClass("is-history", period.historical);
    bar.toggleClass("continues-before", span.continuesBefore);
    bar.toggleClass("continues-after", span.continuesAfter);
    const file = this.app.vault.getAbstractFileByPath(item.path);
    if (file instanceof TFile) {
      const { folder, rules } = this.getTimelineColors();
      const color = resolveNoteColor(this.app, file, file.path, rules, folder);
      if (color) {
        bar.addClass("has-note-color");
        bar.style.setProperty("--manager-schedule-note-color", color);
      }
    }

    const dates = period.target
      ? `${period.start} to ${period.target}`
      : `Starts ${period.start}${period.historical ? "" : ", no target date"}`;
    const open = bar.createEl("button", {
      cls: "manager-schedule-span-open",
      attr: { title: `${item.title} · ${dates}`, "aria-label": `Open ${item.title}, ${dates}` }
    });
    if (item.cover) {
      const image = open.createEl("img", { cls: "manager-schedule-cover", attr: { src: item.cover, alt: "", loading: "lazy", referrerpolicy: "no-referrer" } });
      image.onerror = () => image.remove();
    }
    open.createSpan({ text: item.title });
    open.onclick = () => void this.openNote(item.path);
    const edit = bar.createEl("button", { cls: "manager-schedule-edit", attr: { title: "Edit plan dates", "aria-label": `Edit plan dates for ${item.title}` } });
    setIcon(edit, "calendar-days");
    edit.onclick = () => this.editPeriod(item, period.historical ? period : undefined);
  }

  private chooseMedia(): void {
    const items: SchedulePickerItem[] = [];
    const coverField = this.getCoverField();
    for (const { kind, file, properties } of mediaNotes(this.app, this.getFolder, MEDIA_ORDER)) {
      if (properties.status !== false) continue;
      items.push({ ...toLibraryMedia(kind, file.path, file.basename, properties), cover: coverUrl(this.app, file, properties[coverField]) });
    }
    if (!items.length) {
      new Notice("No in-progress items found in the configured Media folders.");
      return;
    }
    items.sort((left, right) => left.title.localeCompare(right.title));
    new SchedulePicker(this.app, items, item => this.editPeriod(item)).open();
  }

  private editPeriod(item: Pick<ScheduleItem, "path" | "title">, history?: SchedulePeriod): void {
    const file = this.app.vault.getAbstractFileByPath(item.path);
    if (!(file instanceof TFile)) { new Notice("Media note no longer exists."); this.reload(); return; }
    new ScheduleDatesModal(this.app, file, item.title, () => this.queueReload(), history).open();
  }

  private async openNote(path: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) { new Notice("Scheduled note no longer exists."); this.reload(); return; }
    await this.app.workspace.getLeaf(true).openFile(file);
  }
}

export function registerScheduleView(
  plugin: Plugin, getFolder: MediaFolderSetting, getCoverField: () => string,
  getTimelineColors: () => TimelineColorOptions
): () => Promise<void> {
  plugin.registerView(VIEW_TYPE, leaf => new ScheduleView(leaf, getFolder, getCoverField, getTimelineColors));
  const open = async (): Promise<void> => {
    const workspace = plugin.app.workspace;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  };
  plugin.addCommand({ id: "open-schedule", name: "Schedule: Open panel", icon: ICON, callback: () => void open() });
  return open;
}
