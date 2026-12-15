import assert from "node:assert/strict";
import { devNoteFileName } from "./new-note";

assert.equal(devNoteFileName(" Event Streams "), "Event Streams.md");
assert.equal(devNoteFileName("Café.MD"), "Café.md");
for (const input of [" ", ".md", "../Outside", "a/b", "a\\b", "heading#section", "CON", "name."]) {
  assert.throws(() => devNoteFileName(input), /note name/);
}
