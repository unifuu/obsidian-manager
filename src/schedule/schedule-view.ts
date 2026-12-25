import { App, Component, ItemView, Notice, Plugin, TFile, setIcon } from "obsidian";
import { localDate } from "../media-library/matching";
import { labelValues, libraryStatus, MEDIA_ORDER } from "../media-library/library-model";
import { CATEGORIES, coverUrl, mediaFolderPaths, mediaNotes, type MediaFolderSetting } from "../media-library/library-notes";
import { renderScheduleArtwork, scheduleArtworkDurationSeconds, scheduleArtworkPanDistance } from "./schedule-artwork";
import { ScheduleDatesModal } from "./schedule-dates-modal";
import { DAYS_PER_WEEK, scheduleDate, scheduleDayOffset, scheduleSpans, scheduleWeekStart, ScheduleItem, ScheduleLane, SchedulePeriod, ScheduleSpan, shiftScheduleDate, toScheduleItem } from "./schedule-model";
import { SchedulePicker, SchedulePickerItem } from "./schedule-picker";
import type { TimelineColorOptions } from "../timeline/folder-colors";
import { resolveNoteColor } from "../timeline/timeline-cover";
import { disableDashboardTooltips } from "../shared/dashboard-tooltips";
import type { MediaKind } from "../media-library/matching";

const VIEW_TYPE = "manager-schedule";
const ICON = "calendar-range";
const LANE_BY_KIND: Record<MediaKind, ScheduleLane> = { game: "games", book: "books", anime: "anime", movie: "movies" };
const WEEK_LABEL = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const DAY_WIDTH = 32;
const WEEK_WIDTH = DAYS_PER_WEEK * DAY_WIDTH;
const BUFFER_WEEKS = 12;
const WEEKS = BUFFER_WEEKS * 2 + 1;
const DAYS = WEEKS * DAYS_PER_WEEK;

export const DEFAULT_SCHEDULE_ARTWORK_ROLL_SPEED = 1;
export const SCHEDULE_ARTWORK_ROLL_SPEED_MIN = 0;
export const SCHEDULE_ARTWORK_ROLL_SPEED_MAX = 2;
export const SCHEDULE_ARTWORK_ROLL_SPEED_STEP = 0.1;

export interface ScheduleArtworkSpeedSetting {
  getSpeed(): number;
  subscribe(listener: () => void): () => void;
}

/** Roll speed multiplier, 0x to 2.0x in 0.1 steps; 0 stops and 1.0x is 10 px/s. */
export function normalizeScheduleArtworkRollSpeed(value: unknown): number {
  const speed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(speed)) return DEFAULT_SCHEDULE_ARTWORK_ROLL_SPEED;
  const stepped = Math.round(speed / SCHEDULE_ARTWORK_ROLL_SPEED_STEP) * SCHEDULE_ARTWORK_ROLL_SPEED_STEP;
  return Math.min(SCHEDULE_ARTWORK_ROLL_SPEED_MAX,
    Math.max(SCHEDULE_ARTWORK_ROLL_SPEED_MIN, Math.round(stepped * 10) / 10));
}

export type ScheduleBoardState = { week: string; weekOffset: number };
export const createScheduleBoardState = (): ScheduleBoardState => ({
  week: scheduleWeekStart(localDate(new Date())), weekOffset: 0
});

export class ScheduleBoard extends Component {
  private items = new Map<string, ScheduleItem>();
  private refreshTimer: number | undefined;
  private scrollObserver?: ResizeObserver;
  private artworkObserver?: ResizeObserver;
  private active = false;

  constructor(
    private app: App, private containerEl: HTMLElement, private kind: MediaKind | "all", private getFolder: MediaFolderSetting, private getCoverField: () => string,
    private getTimelineColors: () => TimelineColorOptions, private state: ScheduleBoardState = createScheduleBoardState(),
    private artworkSpeed?: ScheduleArtworkSpeedSetting
  ) { super(); }

  private get kinds(): readonly MediaKind[] { return this.kind === "all" ? MEDIA_ORDER : [this.kind]; }

  private get week(): string { return this.state.week; }
  private set week(value: string) { this.state.week = value; }
  private get weekOffset(): number { return this.state.weekOffset; }
  private set weekOffset(value: number) { this.state.weekOffset = value; }

  onload(): void {
    this.active = true;
    this.register(disableDashboardTooltips(this.containerEl));
    this.containerEl.addClass("manager-schedule");
    if (this.artworkSpeed) this.register(this.artworkSpeed.subscribe(() => this.applyArtworkSpeed()));
    this.reload();
    const affectsSchedule = (path: string) => this.kinds.some(kind => mediaFolderPaths(kind, this.getFolder).some(root =>
      path === root || path.startsWith(root + "/") || root.startsWith(path + "/")));
    this.registerEvent(this.app.metadataCache.on("changed", file => {
      if (affectsSchedule(file.path)) this.queueReload();
    }));
    this.registerEvent(this.app.vault.on("delete", file => {
      if (affectsSchedule(file.path)) this.queueReload();
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (affectsSchedule(file.path) || affectsSchedule(oldPath)) this.queueReload();
    }));
  }

  private get artworkRollSpeed(): number {
    return normalizeScheduleArtworkRollSpeed(this.artworkSpeed?.getSpeed());
  }

  private applyArtworkSpeed(speed = this.artworkRollSpeed): void {
    this.containerEl.querySelectorAll<HTMLImageElement>(".manager-schedule-artwork")
      .forEach(image => this.updateArtworkDuration(image, speed));
  }

  /**
   * Give one bar's artwork a duration from its actual pan distance, so
   * portrait book covers and landscape game banners roll at the same
   * pixels per second instead of finishing in the same time.
   */
  private updateArtworkDuration(image: HTMLImageElement, speed = this.artworkRollSpeed): void {
    const bar = image.parentElement;
    if (!bar || !image.naturalWidth || !image.naturalHeight) return;
    const pan = scheduleArtworkPanDistance(
      bar.clientWidth, bar.clientHeight, image.naturalWidth, image.naturalHeight);
    const duration = scheduleArtworkDurationSeconds(pan, speed);
    if (!duration) {
      image.style.animation = "none";
      image.style.objectPosition = "50% 30%";
      return;
    }
    image.style.removeProperty("animation");
    image.style.removeProperty("object-position");
    image.style.setProperty("--manager-schedule-artwork-duration", `${duration}s`);
  }

  onunload(): void {
    this.active = false;
    if (this.refreshTimer !== undefined) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    this.scrollObserver?.disconnect();
    this.artworkObserver?.disconnect();
    this.items.clear();
    this.containerEl.empty();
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
    for (const { file, properties } of mediaNotes(this.app, this.getFolder, this.kinds)) {
      const item = toScheduleItem(file.path, file.basename, properties);
      if (item) {
        item.banner = coverUrl(this.app, file, properties.banner) ?? undefined;
        item.cover = coverUrl(this.app, file, properties[this.getCoverField()]) ?? undefined;
        this.items.set(item.path, item);
      }
    }
    this.draw();
  }

  private draw(): void {
    this.scrollObserver?.disconnect();
    this.artworkObserver?.disconnect();
    // Bar width decides the rendered image height, so recompute each
    // roll duration whenever a bar changes size.
    this.artworkObserver = new ResizeObserver(entries => {
      for (const entry of entries) {
        const image = entry.target.querySelector<HTMLImageElement>(".manager-schedule-artwork");
        if (image) this.updateArtworkDuration(image);
      }
    });
    this.containerEl.empty();
    const header = this.containerEl.createDiv({ cls: "manager-schedule-header" });
    const category = this.kind === "all" ? undefined : CATEGORIES[this.kind];
    header.createEl("h2", { cls: "manager-schedule-title", text: category ? `${category.label} schedule` : "Schedule" });
    const actions = header.createDiv({ cls: "manager-schedule-actions" });
    const add = actions.createEl("button", { text: "Add plan", cls: "mod-cta", attr: { type: "button" } });
    add.onclick = () => this.chooseMedia();

    if (!this.items.size) {
      this.containerEl.createDiv({
        cls: "manager-schedule-empty", text: `No ${category?.singular ?? "media"} plans yet. Add a plan or set dates from a note’s menu.`
      });
      return;
    }
    const today = localDate(new Date());
    const controls = this.containerEl.createDiv({ cls: "manager-schedule-controls" });
    const previous = controls.createEl("button", { attr: { type: "button", "aria-label": "Previous week", title: "Previous week" } });
    setIcon(previous, "chevron-left");
    const date = controls.createEl("input", { type: "date", value: this.week, attr: { "aria-label": "Week starting on" } });
    const next = controls.createEl("button", { attr: { type: "button", "aria-label": "Next week", title: "Next week" } });
    setIcon(next, "chevron-right");
    const todayButton = controls.createEl("button", { text: "Today", attr: { type: "button" } });

    const firstDate = shiftScheduleDate(this.week, -BUFFER_WEEKS * DAYS_PER_WEEK);
    const scroller = this.containerEl.createDiv({
      cls: "manager-schedule-scroll",
      attr: { tabindex: "0", role: "region", "aria-label": "Schedule timeline", dir: "ltr" }
    });
    const board = scroller.createDiv({ cls: "manager-schedule-board" });
    board.style.setProperty("--manager-schedule-days", String(DAYS));
    board.style.setProperty("--manager-schedule-day-width", `${DAY_WIDTH}px`);
    this.renderAxis(board, firstDate, today);
    const spans = scheduleSpans([...this.items.values()], firstDate, DAYS);
    for (const kind of this.kinds) {
      this.renderLane(board, spans.get(LANE_BY_KIND[kind]) ?? [], this.kind === "all" ? CATEGORIES[kind].label : "");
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

  private renderLane(board: HTMLElement, spans: ScheduleSpan[], label: string): void {
    const row = board.createDiv({ cls: "manager-schedule-lane" });
    row.createDiv({ cls: "manager-schedule-lane-label", text: label });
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
    // Books and games both use full-bleed artwork. Books prefer the cover,
    // games prefer the banner. Each image gets its own roll duration from
    // its actual pan distance, so both roll at the same pixels per second
    // for the speed set in the header.
    const onArtworkLoad = (image: HTMLImageElement): void => {
      bar.addClass("has-artwork");
      this.updateArtworkDuration(image);
      this.artworkObserver?.observe(bar);
    };
    if (item.lane === "books") {
      renderScheduleArtwork(bar, "manager-schedule-artwork", item.cover, item.banner, onArtworkLoad);
    } else {
      renderScheduleArtwork(bar, "manager-schedule-artwork", item.banner, item.cover, onArtworkLoad);
    }
    const open = bar.createEl("button", {
      cls: "manager-schedule-span-open",
      attr: { title: `${item.title} · ${dates}`, "aria-label": `Open ${item.title}, ${dates}` }
    });
    open.createSpan({ text: item.title });
    open.onclick = () => void this.openNote(item.path);
    const edit = bar.createEl("button", { cls: "manager-schedule-edit", attr: { title: "Edit plan dates", "aria-label": `Edit plan dates for ${item.title}` } });
    setIcon(edit, "calendar-days");
    edit.onclick = () => this.editPeriod(item, period.historical ? period : undefined);
  }

  private chooseMedia(): void {
    const items: SchedulePickerItem[] = [];
    const coverField = this.getCoverField();
    for (const { file, properties } of mediaNotes(this.app, this.getFolder, this.kinds)) {
      if (libraryStatus(properties) !== "playing") continue;
      items.push({
        path: file.path,
        title: labelValues(properties.title)[0] || file.basename,
        aliases: [...new Set([file.basename, ...labelValues(properties.aliases)])],
        banner: coverUrl(this.app, file, properties.banner),
        cover: coverUrl(this.app, file, properties[coverField])
      });
    }
    if (!items.length) {
      new Notice("No in-progress notes found in the scheduled folders.");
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

type ScheduleOpeners = Record<MediaKind, () => Promise<void>>;

function renderScheduleDestinations(container: HTMLElement, openers: ScheduleOpeners): void {
  const buttons = container.createDiv({ cls: "manager-schedule-actions" });
  for (const kind of MEDIA_ORDER) {
    const button = buttons.createEl("button", { text: `${CATEGORIES[kind].label} schedule`, attr: { type: "button" } });
    button.onclick = () => void openers[kind]();
  }
}

export function registerScheduleView(plugin: Plugin, openers: ScheduleOpeners, openDashboardSchedule: () => Promise<void>): void {
  // Older workspaces may still contain a saved Schedule leaf.
  class LegacyScheduleView extends ItemView {
    getViewType(): string { return VIEW_TYPE; }
    getDisplayText(): string { return "Schedule"; }
    getIcon(): string { return ICON; }
    async onOpen(): Promise<void> {
      const page = this.contentEl.createDiv({ cls: "manager-today-page" });
      page.createEl("h1", { text: "Schedule" });
      renderScheduleDestinations(page, openers);
    }
    async onClose(): Promise<void> { this.contentEl.empty(); }
  }
  plugin.registerView(VIEW_TYPE, leaf => new LegacyScheduleView(leaf));
  plugin.addCommand({
    id: "open-schedule", name: "Schedule: Open panel", icon: ICON,
    callback: () => void openDashboardSchedule()
  });
}
