import { deepStrictEqual, throws } from "node:assert";
import { completePlannedPeriod, orderScheduleProperties, readSchedulePlan, updateHistoricalPeriod, scheduleDate, scheduleSpans, scheduleWeekStart, shiftScheduleDate, toScheduleItem, updateSchedulePeriod } from "./schedule-model";

function equal(actual: unknown, expected: unknown, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

equal(scheduleDate("2026-02-29"), undefined, "Reject invalid calendar dates");
equal(scheduleDate("2026-12-11"), "2026-12-11", "Keep ISO dates");
equal(scheduleDate(["[[2026-12-11]]"]), "2026-12-11", "Read a one-item wikilink date list");
const scheduled = toScheduleItem("Games/A.md", "A", {
  type: "[[🎮]]", title: "Example game", progress: 5, chapters: 10,
  start: ["[[2026-12-01]]"], target: "[[2026-12-10]]", history: ["2026-10-01/2026-10-07"]
});
equal(scheduled, {
  path: "Games/A.md", title: "Example game", lane: "games", progress: { current: 5, total: 10, label: "chapters" },
  periods: [{ start: "2026-10-01", target: "2026-10-07", historical: true }, { start: "2026-12-01", target: "2026-12-10", historical: false }]
}, "Read current and historical game periods");
equal(toScheduleItem("Games/Finished.md", "Finished", {
  type: "[[🎮]]", history: ["2026-08-01/2026-09-15"]
}), {
  path: "Games/Finished.md", title: "Finished", lane: "games", progress: undefined,
  periods: [{ start: "2026-08-01", target: "2026-09-15", historical: true }]
}, "Show a note with history but no active period");
const properties: Record<string, unknown> = { start: "2026-12-01", target: "2026-12-15", unrelated: "keep" };
completePlannedPeriod(properties, "2026-12-11");
equal(properties, { unrelated: "keep", history: ["2026-12-01/2026-12-11"] }, "Move a completed plan to history using the actual date");
const linkedProperties: Record<string, unknown> = { start: ["[[2026-12-02]]"], target: "[[2026-12-13]]", unrelated: "keep" };
updateSchedulePeriod(linkedProperties, "2026-12-03", "2026-12-14");
equal(linkedProperties, { start: ["[[2026-12-03]]"], target: "[[2026-12-14]]", unrelated: "keep" }, "Preserve list and wikilink date formats when editing");

const legacyPlan = {
  schedule_start: ["[[2026-12-02]]"], schedule_end: "[[2026-12-13]]",
  status: true, finished: "2026-10-04", history: ["2026-10-01/2026-10-04"], custom: { keep: true }
};
const edit = { ...legacyPlan };
deepStrictEqual(readSchedulePlan(edit), { start: "2026-12-02", target: "2026-12-13" });
throws(() => updateSchedulePeriod(edit, "2026-12-03", "2026-12-01"), /target date must not be before the start date/);
deepStrictEqual(edit, legacyPlan);
updateSchedulePeriod(edit, "2026-12-03");
deepStrictEqual(readSchedulePlan(edit), { start: "2026-12-03", target: undefined });
deepStrictEqual(edit, {
  start: ["[[2026-12-03]]"], status: true, finished: "2026-10-04",
  history: ["2026-10-01/2026-10-04"], custom: { keep: true }
});

const dated = toScheduleItem("Books/Example.md", "Example", {
  type: "book", start: "2026-12-31", target: "2027-01-02", history: ["2026-12-01/2027-01-01"]
});
if (!dated) throw new Error("Expected a scheduled book");
const nextPlan = { ...dated, title: "Next", periods: [{ start: "2027-01-03", historical: false }] };
const olderPlan = { ...dated, title: "Older", periods: [{ start: "2026-12-27", target: "2026-12-30", historical: false }] };
const spans = scheduleSpans([dated, nextPlan, olderPlan], "2026-12-31", 4).get("books");
deepStrictEqual(spans?.map(({ item, period, firstDay, lastDay, row, continuesBefore, continuesAfter }) =>
  [item.title, period.historical, firstDay, lastDay, row, continuesBefore, continuesAfter]), [
  ["Example", false, 0, 2, 1, false, false],
  ["Example", true, 0, 1, 2, true, false],
  ["Next", false, 3, 3, 1, false, false]
]);
const clipped = scheduleSpans([dated], "2027-01-01", 1).get("books")?.find(span => !span.period.historical);
deepStrictEqual(clipped && [clipped.firstDay, clipped.lastDay, clipped.continuesBefore, clipped.continuesAfter], [0, 0, true, true]);
deepStrictEqual(scheduleWeekStart("2027-01-02"), "2026-12-27");
deepStrictEqual(scheduleWeekStart("2027-01-03"), "2027-01-03");
deepStrictEqual(scheduleWeekStart("2027-01-04"), "2027-01-03");
deepStrictEqual(shiftScheduleDate("2026-03-09", -2), "2026-03-07");
deepStrictEqual(shiftScheduleDate("2028-02-28", 1), "2028-02-29");
const archived = { start: "2026-11-25", schedule_history: ["keep", { start: "[[2026-11-01]]", end: "2026-11-30", custom: 1 }] };
const original = { start: "2026-11-01", target: "2026-11-30" };
updateHistoricalPeriod(archived, original, "2026-11-03", "2026-11-20");
deepStrictEqual(archived, { start: "2026-11-25", schedule_history: ["keep", { start: "[[2026-11-03]]", end: "2026-11-20", custom: 1 }] });
throws(() => updateHistoricalPeriod(archived, original, "2026-11-04"), /changed/);
const stringHistory = { history: ["2026-11-01/2026-11-30"] };
updateHistoricalPeriod(stringHistory, original, "2026-11-04", "2026-11-05");
deepStrictEqual(stringHistory.history, ["2026-11-04/2026-11-05"]);
const ordered = { history: ["2026-11-01/2026-11-30"], type: "game", status: false, finished: null, tags: ["example"] };
updateSchedulePeriod(ordered, "2026-12-03");
orderScheduleProperties(ordered);
equal(ordered, {
  type: "game", status: false, start: "2026-12-03", target: null,
  finished: null, tags: ["example"], history: ["2026-11-01/2026-11-30"]
}, "Put dates between status and finished and keep history after tags");
const withoutTags = { finished: true, custom: { keep: true }, schedule_history: ["2026-12-11"] };
orderScheduleProperties(withoutTags);
equal(withoutTags, {
  start: null, target: null, finished: true, custom: { keep: true }, history: ["2026-12-11"]
}, "Add missing date fields before finished and put legacy history last");
const withoutSchedule = { type: "game", status: false };
orderScheduleProperties(withoutSchedule);
equal(withoutSchedule, { type: "game", status: false, start: null, target: null, history: [] }, "Add missing schedule properties");
console.log("Schedule model tests passed.");
