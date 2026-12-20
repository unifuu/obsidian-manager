import { formatActivityDuration } from "./activity-duration";
import { focusChartBuckets, type FocusInterval, type FocusPeriod } from "./focus-review-model";

export interface FocusChartActivity {
  key: string;
  label: string;
  color: string;
}

export function renderFocusChart(
  root: HTMLElement, period: Exclude<FocusPeriod, "day">, start: Date, end: Date,
  intervals: readonly FocusInterval[], activities: readonly FocusChartActivity[],
  selected: number, onSelect: (index: number) => void
): void {
  const buckets = focusChartBuckets(intervals, start, end, period);
  const peak = Math.max(0, ...buckets.map(bucket => bucket.total));
  if (!peak) return;

  const monthly = period === "year";
  let current = selected;
  if (current < 0 || current >= buckets.length) {
    current = buckets.length - 1;
    while (current > 0 && !buckets[current].total) current--;
  }
  const chart = root.createEl("section", { cls: "manager-focus-chart", attr: { "aria-label": "Stacked activity chart" } });
  const heading = chart.createDiv({ cls: "manager-focus-chart-heading" });
  heading.createEl("h4", { text: "Time breakdown" });
  heading.createSpan({ cls: "manager-focus-chart-scale", text: `${monthly ? "Monthly" : "Daily"} · 0–${formatActivityDuration(peak)}` });
  const scroll = chart.createDiv({ cls: "manager-focus-chart-scroll" });
  const columns = scroll.createDiv({ cls: "manager-focus-chart-columns" });
  columns.style.gridTemplateColumns = `repeat(${buckets.length}, minmax(29px, 1fr))`;
  const details = chart.createDiv({ cls: "manager-focus-chart-details", attr: { "aria-live": "polite" } });
  const full = new Intl.DateTimeFormat(undefined, monthly ? { month: "long", year: "numeric" } : { dateStyle: "medium" });
  const compact = new Intl.DateTimeFormat(undefined, monthly ? { month: "short" }
    : period === "week" ? { weekday: "short" } : { day: "numeric" });
  const drawDetails = (index: number) => {
    details.empty();
    const bucket = buckets[index];
    if (!bucket) {
      details.setText(`Select a bar to see the ${monthly ? "month" : "day"}’s breakdown.`);
      return;
    }
    details.createEl("strong", { text: `${full.format(bucket.date)} · ${bucket.total ? formatActivityDuration(bucket.total) : "0m"}` });
    if (!bucket.total) return;
    const list = details.createEl("ul");
    for (const activity of activities) {
      const duration = bucket.segments.get(activity.key);
      if (!duration) continue;
      const row = list.createEl("li");
      addFocusSwatch(row, activity.color);
      row.createSpan({ text: `${activity.label} ${formatActivityDuration(duration)}` });
    }
  };

  for (const [index, bucket] of buckets.entries()) {
    const button = columns.createEl("button", {
      cls: "manager-focus-chart-column", attr: {
        type: "button", "aria-pressed": String(index === current),
        "aria-label": `${full.format(bucket.date)}, ${bucket.total ? formatActivityDuration(bucket.total) : "no logged time"}`
      }
    });
    const plot = button.createSpan({ cls: "manager-focus-chart-plot", attr: { "aria-hidden": "true" } });
    for (const activity of activities) {
      const duration = bucket.segments.get(activity.key);
      if (!duration) continue;
      const segment = plot.createSpan({ cls: "manager-focus-chart-segment" });
      segment.style.flexBasis = `${duration / peak * 100}%`;
      segment.style.backgroundColor = activity.color;
    }
    button.createSpan({ cls: "manager-focus-chart-label", text: compact.format(bucket.date) });
    button.onclick = () => {
      onSelect(index);
      for (const [position, column] of Array.from(columns.children).entries()) column.setAttribute("aria-pressed", String(position === index));
      drawDetails(index);
    };
  }
  drawDetails(current);
}

export function addFocusSwatch(parent: HTMLElement, color: string): void {
  const swatch = parent.createSpan({ cls: "manager-focus-swatch", attr: { "aria-hidden": "true" } });
  swatch.style.backgroundColor = color;
}
