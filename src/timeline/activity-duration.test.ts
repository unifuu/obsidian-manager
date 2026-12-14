import { deepStrictEqual } from "node:assert";
import { activityDurations, activityNoteTotals, formatActivityDuration } from "./activity-duration";

const minute = 60_000;
const labels = (durations: Map<number, number>) => [...durations].map(([start, duration]) => [start, formatActivityDuration(duration)]);
deepStrictEqual(labels(activityDurations([110, 15, 0, 15, 60, 111].map(value => value * minute))), [
  [15 * minute, "15m"], [60 * minute, "45m"], [110 * minute, "50m"], [111 * minute, "1m"]
]);
deepStrictEqual(labels(activityDurations([0, 60 * minute, 150 * minute, 150 * minute + 1000])), [
  [60 * minute, "1h"], [150 * minute, "1h 30m"], [150 * minute + 1000, "<1m"]
]);
deepStrictEqual([...activityDurations([25 * minute])], []);
deepStrictEqual(labels(activityDurations([(11 * 60 + 46) * minute, (12 * 60 + 48) * minute])), [[(12 * 60 + 48) * minute, "1h 2m"]]);
const elapsed = activityDurations([0, 15 * minute, 60 * minute]);
deepStrictEqual(activityNoteTotals(elapsed, new Map([[0, new Set(["Notes/A.md"])], [15 * minute, new Set(["Notes/A.md", "Notes/B.md"])]])), [
  [undefined, 45 * minute], ["Notes/A.md", 15 * minute]
]);
deepStrictEqual(activityNoteTotals(activityDurations([0, minute, 3 * minute, 4 * minute]), new Map([
  [0, new Set(["Notes/A.md"])], [minute, new Set(["Notes/B.md"])], [3 * minute, new Set(["Notes/A.md"])]
])), [
  ["Notes/A.md", 2 * minute], ["Notes/B.md", 2 * minute]
]);
deepStrictEqual(activityNoteTotals(activityDurations([0, 90 * minute, 120 * minute]), new Map([
  [0, new Set(["Notes/Writing.md"])], [90 * minute, new Set(["Notes/Shower.md"])]
])), [["Notes/Writing.md", 90 * minute], ["Notes/Shower.md", 30 * minute]]);
console.log("Timeline activity duration tests passed.");
