import assert from "node:assert/strict";
import { gameNoteFilename, gameTemplateProperties } from "./game-note-template";

const template = { type: ["[[🎮]]"], title: null, status: false, labels: ["A", "B"] };
assert.deepEqual(gameTemplateProperties(template, "A Game: Part II"), { ...template, title: "A Game: Part II" });
assert.equal(template.title, null);
assert.equal(gameNoteFilename("A Game: Part II"), "A Game - Part II.md");
assert.equal(gameNoteFilename("Animal Crossing: New Horizons"), "Animal Crossing - New Horizons.md");
assert.equal(gameNoteFilename("../別のゲーム"), "別のゲーム.md");
assert.throws(() => gameNoteFilename("..."));
assert.throws(() => gameTemplateProperties({ type: "book" }, "A Game"));

console.log("Game note template tests passed.");
