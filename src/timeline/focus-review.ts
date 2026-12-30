import { App, Component, Modal, setIcon } from "obsidian";
import { localDay } from "../daily-notes/today-model";
import { formatActivityDuration } from "./activity-duration";
import { focusRange, groupFocusByColor, rankFocusActivities, type FocusPeriod } from "./focus-review-model";
import type { NoteActivity, NoteTimeline } from "./note-timeline";

import { addFocusSwatch, renderFocusChart } from "./focus-review-chart";
import { timelineNoteColor } from "./timeline-cover";
import type { TimelineColorOptions } from "./folder-colors";

export class FocusReviewPanel extends Component {
  private period: FocusPeriod = "day";
  private anchor: Date;
  private entries: NoteActivity[] = [];
  private range: ReturnType<typeof focusRange>;
  private request = 0;
  private selectedBar = -1;
  private ready = false;
  private groupByColor = false;
  private results!: HTMLElement;
  private caption!: HTMLElement;
  private next!: HTMLButtonElement;
  private timer?: number;
  private debounce?: number;
  private unsubscribe?: () => void;

  constructor(
    private app: App, private container: HTMLElement, private notes: NoteTimeline, selected: Date,
    private getTimelineColors: () => TimelineColorOptions
  ) {
    super();
    this.anchor = selected > new Date() ? new Date() : selected;
    this.range = focusRange(this.anchor, this.period);
  }

  onload(): void {
    const toolbar = this.container.createDiv({ cls: "manager-focus-toolbar" });
    const controls = toolbar.createDiv({ cls: "manager-focus-controls" });
    const periods = controls.createDiv({ cls: "manager-mindsets manager-mindsets-status-filter", attr: { role: "group", "aria-label": "Summary period" } });
    for (const [value, label] of [["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"]] as const) {
      const button = periods.createEl("button", { text: label, attr: { type: "button", "aria-pressed": String(value === this.period) } });
      button.onclick = () => {
        this.period = value;
        this.selectedBar = -1;
        periods.querySelectorAll("button").forEach(option => option.setAttribute("aria-pressed", String(option === button)));
        void this.loadPeriod();
      };
    }
    const groupToggle = controls.createDiv({ cls: "manager-focus-group-toggle" });
    groupToggle.createSpan({ text: "Group by color" });
    const groupInput = groupToggle.createEl("button", {
      cls: "manager-group-color-switch",
      attr: { type: "button", role: "switch", "aria-checked": "false", "aria-label": "Group by color" }
    });
    groupInput.onclick = () => {
      this.groupByColor = !this.groupByColor;
      groupInput.setAttribute("aria-checked", String(this.groupByColor));
      this.render();
    };
    const navigation = toolbar.createDiv({ cls: "manager-focus-navigation" });
    this.arrow(navigation, -1);
    this.caption = navigation.createEl("h3", { attr: { "aria-live": "polite" } });
    this.next = this.arrow(navigation, 1);
    controls.createEl("button", { cls: "manager-focus-today", text: "Today", attr: { type: "button" } }).onclick = () => {
      this.anchor = new Date();
      this.selectedBar = -1;
      void this.loadPeriod();
    };
    this.results = this.container.createDiv();
    const rules = this.container.createEl("details", { cls: "manager-focus-method" });
    rules.createEl("summary", { text: "How time is counted" });
    rules.createEl("p", { cls: "setting-item-description", text: "Time runs from one activity log to the next on the same day. Today’s latest activity continues until another starts. Calendar events are excluded. The final log on a past day needs an end time to count." });
    this.unsubscribe = this.notes.subscribe(day => {
      if (day < localDay(this.range.start) || day >= localDay(this.range.end)) return;
      window.clearTimeout(this.debounce);
      this.debounce = window.setTimeout(() => void this.loadPeriod(), 120);
    });
    this.timer = window.setInterval(() => { if (this.ready && !this.results.contains(this.results.ownerDocument.activeElement)) this.render(); }, 30_000);
    void this.loadPeriod();
  }

  onunload(): void {
    this.request++;
    this.ready = false;
    this.unsubscribe?.();
    window.clearInterval(this.timer);
    window.clearTimeout(this.debounce);
    this.container.empty();
  }

  private arrow(container: HTMLElement, direction: -1 | 1): HTMLButtonElement {
    const label = direction < 0 ? "Previous period" : "Next period";
    const button = container.createEl("button", { attr: { type: "button", "aria-label": label, title: label } });
    setIcon(button, direction < 0 ? "chevron-left" : "chevron-right");
    button.onclick = () => {
      this.anchor = focusRange(this.anchor, this.period, direction).start;
      this.selectedBar = -1;
      void this.loadPeriod();
    };
    return button;
  }

  private async loadPeriod(): Promise<void> {
    const request = ++this.request;
    this.ready = false;
    this.range = focusRange(this.anchor, this.period);
    const { start, end } = this.range;
    const last = new Date(end);
    last.setDate(last.getDate() - 1);
    const full = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
    this.caption.setText(this.period === "year" ? String(start.getFullYear())
      : this.period === "month" ? start.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : this.period === "week" ? full.formatRange(start, last) : full.format(start));
    this.next.disabled = end > new Date();
    this.results.empty();
    this.results.createEl("p", { text: "Loading Timeline logs…", attr: { role: "status" } });
    try {
      const entries = await this.notes.readRange(localDay(start), localDay(end));
      if (request !== this.request) return;
      this.entries = entries;
      this.ready = true;
      this.render();
    } catch {
      if (request !== this.request) return;
      this.results.empty();
      this.results.createEl("p", { text: "Could not read Timeline logs for this period.", attr: { role: "alert" } });
    }
  }

  private render(): void {
    const { ranking, intervals, ongoing, total } = rankFocusActivities(this.entries, this.range.start, this.range.end, new Date());
    const scrollLeft = this.results.querySelector(".manager-focus-chart-scroll")?.scrollLeft ?? 0;
    this.results.empty();
    const summary = this.results.createDiv({ cls: "manager-focus-summary" });
    for (const [label, value] of [
      ["Logged time", total ? formatActivityDuration(total) : "0m"],
      ["Activities", String(ranking.length)],
      ["Days with time", String(new Set(intervals.map(interval => interval.day)).size)]
    ]) {
      const metric = summary.createDiv({ cls: "manager-focus-metric" });
      metric.createSpan({ text: label });
      metric.createEl("strong", { text: value });
    }
    if (ongoing) {
      const current = this.results.createDiv({ cls: "manager-focus-ongoing" });
      current.createSpan({ cls: "manager-focus-live-label", text: "Ongoing" });
      current.createEl("strong", { text: ongoing.label });
      current.createSpan({ cls: "manager-focus-duration", text: formatActivityDuration(ongoing.milliseconds) });
    }
    if (!ranking.length) {
      const empty = this.results.createDiv({ cls: "manager-focus-empty" });
      empty.createEl("h4", { text: "No timed activities in this period" });
      empty.createEl("p", { text: "Save an activity in the Timeline or choose another period." });
      return;
    }
    const { folder, rules } = this.getTimelineColors();
    const colors = new Map<string, string>();
    for (const { key, day, entry } of [...intervals].sort((a, b) => a.entry.time - b.entry.time)) {
      if (colors.has(key)) continue;
      const color = timelineNoteColor(this.app, entry.detail ?? entry.display ?? "", entry.path,
        this.notes.dailyPath(day), entry.relatedNotes, rules, folder);
      if (color) colors.set(key, color);
    }
    const neutral = "var(--text-faint)";
    const grouped = this.groupByColor
      ? groupFocusByColor(ranking, intervals, key => colors.get(key) ?? neutral)
      : undefined;
    const chartRanking = grouped?.ranking ?? ranking.map(item => ({
      ...item,
      count: 1,
      color: colors.get(item.key) ?? neutral
    }));
    const chartIntervals = grouped?.intervals ?? intervals;
    if (this.period !== "day") {
      renderFocusChart(this.results, this.period, this.range.start, this.range.end, chartIntervals,
        chartRanking.map(item => ({ key: item.key, label: item.label, color: item.color })),
        this.selectedBar, index => { this.selectedBar = index; });
      const chartScroll = this.results.querySelector(".manager-focus-chart-scroll");
      if (chartScroll) chartScroll.scrollLeft = scrollLeft;
    }
    const section = this.results.createEl("section", { cls: "manager-focus-ranking-section" });
    section.createEl("h4", { text: this.groupByColor ? "Color ranking" : "Activity ranking" });
    const table = section.createEl("table", { cls: "manager-focus-ranking", attr: { "aria-label": "Activities ranked by time" } });
    const columns = table.createEl("thead").createEl("tr");
    for (const label of ["Rank", "Activity", "Time", "Share"]) columns.createEl("th", { text: label, attr: { scope: "col" } });
    const body = table.createEl("tbody");
    const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
    for (const [index, { key, label, milliseconds, color }] of chartRanking.entries()) {
      const row = body.createEl("tr");
      row.createEl("td", { cls: "manager-focus-rank", text: String(index + 1) });
      const name = row.createEl("th", { attr: { scope: "row" } }).createSpan({ cls: "manager-focus-activity-name" });
      addFocusSwatch(name, color);
      name.createSpan({ text: label });
      row.createEl("td", { cls: "manager-focus-duration", text: formatActivityDuration(milliseconds) });
      row.createEl("td", { cls: "manager-focus-share", text: percent.format(milliseconds / total) });
    }
  }
}


export class FocusReviewModal extends Modal {
  private panel?: FocusReviewPanel;

  constructor(app: App, private notes: NoteTimeline, private selected: Date,
    private getTimelineColors: () => TimelineColorOptions) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("Focus review");
    this.modalEl.addClass("manager-focus-review");
    this.panel = new FocusReviewPanel(this.app, this.contentEl, this.notes, this.selected, this.getTimelineColors);
    this.panel.load();
  }

  onClose(): void {
    this.panel?.unload();
    this.panel = undefined;
  }
}
