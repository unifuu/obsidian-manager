import assert from "node:assert/strict";
import { resolveSeriesNoteName } from "../src/series-reference";

const seriesNotes = ["🔖 Spider-Man", "🔖 Example Série", "🔖 Zelda"];

assert.equal(resolveSeriesNoteName("Spider-Man Collection", seriesNotes), "🔖 Spider-Man");
assert.equal(resolveSeriesNoteName("Example Série Franchise", seriesNotes), "🔖 Example Série");
assert.equal(resolveSeriesNoteName("The Matrix Collection", seriesNotes), undefined);

console.log("Series reference tests passed.");
