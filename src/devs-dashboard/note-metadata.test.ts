import assert from "node:assert/strict";
import { applyMetadataEdits, metadataValues } from "./note-metadata";

const original = { category: "[[Networking]]", aliases: ["Sample"], tags: [], related: undefined };
const note: Record<string, unknown> = { ...original, custom: { keep: true } };
applyMetadataEdits(note, original, { related: ["[[Devs/Threads|Threads]]", "[HTTP](./HTTP.md)"] });
assert.deepEqual(note, {
  ...original,
  related: ["[[Devs/Threads|Threads]]", "[HTTP](./HTTP.md)"],
  custom: { keep: true }
});
assert.throws(() => applyMetadataEdits(note, original, { category: ["New"], related: [] }), /changed while/);
assert.equal(note.category, original.category);
assert.deepEqual(metadataValues(original.category), ["[[Networking]]"]);
console.log("Devs metadata tests passed.");
