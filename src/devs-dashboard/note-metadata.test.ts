import assert from "node:assert/strict";
import { addNoteCategory, moveNoteCategory } from "./categories";
import { addRelatedNote, devSearchMatcher, metadataValues } from "./note-metadata";

assert.deepEqual(metadataValues(["[[Networking]]", {}, "  ", "[HTTP](./HTTP.md)"]), ["[[Networking]]", "[HTTP](./HTTP.md)"]);
const either = devSearchMatcher(" Scalability, , Reliability ");
assert.equal(either("scalability section"), true);
assert.equal(either("reliability checklist"), true);
assert.equal(either("performance notes"), false);
const both = devSearchMatcher("Scalability Reliability");
assert.equal(both("reliability and scalability"), true);
assert.equal(both("scalability section"), false);
assert.equal(devSearchMatcher(" , ")("performance notes"), true);

const note: Record<string, unknown> = {
  category: ["[[Topics/Networking|Networks]]", "[Storage](./Storage.md)", "networks"],
  aliases: ["Sample"],
  tags: ["engineering"],
  related: ["[[HTTP]]"],
  custom: { keep: true }
};
moveNoteCategory(note, ["Backend"], "networks", "[[Design/Projects]]");
assert.deepEqual(note, {
  category: ["[[Design/Projects]]", "[Storage](./Storage.md)"],
  aliases: ["Sample"],
  tags: ["engineering"],
  related: ["[[HTTP]]"],
  custom: { keep: true }
});
assert.throws(() => moveNoteCategory(note, ["Backend"], "networks", "AI"), /source category changed/i);
assert.throws(() => moveNoteCategory(note, ["Backend"], "projects", "PROJECTS"), /different category/i);
moveNoteCategory(note, ["Backend"], "projects", "Storage");
assert.deepEqual(note.category, ["[Storage](./Storage.md)"]);

const scalar = { category: "[[Networking]]" };
moveNoteCategory(scalar, [], "networking", "AI");
assert.deepEqual(scalar, { category: "AI" });

const inferred: Record<string, unknown> = { custom: "Keep" };
moveNoteCategory(inferred, ["Frontend", "System Design"], "system design", "AI");
assert.deepEqual(inferred, { category: ["AI"], custom: "Keep" });

const uncategorized = { category: [] };
moveNoteCategory(uncategorized, [], "uncategorized", "Projects");
assert.deepEqual(uncategorized, { category: ["Projects"] });

const unknownEntries = { category: [42, "AI"] };
moveNoteCategory(unknownEntries, [], "ai", "Projects");
assert.deepEqual(unknownEntries, { category: [42, "Projects"] });
const unsupported = { category: { current: "AI" } };
assert.throws(() => moveNoteCategory(unsupported, [], "uncategorized", "AI"), /unsupported format/i);
assert.deepEqual(unsupported, { category: { current: "AI" } });

const addToScalar = { category: "[[Topics/Design|System Design]]", custom: { keep: true } };
addNoteCategory(addToScalar, ["Backend"], "[Projects](Projects.md)");
assert.deepEqual(addToScalar, {
  category: ["[[Topics/Design|System Design]]", "[Projects](Projects.md)"],
  custom: { keep: true }
});
addNoteCategory(addToScalar, ["Backend"], "PROJECTS");
assert.deepEqual(addToScalar.category, ["[[Topics/Design|System Design]]", "[Projects](Projects.md)"]);

const addToInferred = { category: [42] };
addNoteCategory(addToInferred, ["AI"], "Projects");
assert.deepEqual(addToInferred.category, [42, "AI", "Projects"]);
const addToUncategorized: Record<string, unknown> = {};
addNoteCategory(addToUncategorized, [], "Projects");
assert.deepEqual(addToUncategorized.category, ["Projects"]);
assert.throws(() => addNoteCategory(unsupported, [], "Projects"), /unsupported format/i);

const destination: Record<string, unknown> = { related: "[[Existing]]", category: ["AI"], custom: true };
addRelatedNote(destination, "[[New Note]]", () => false);
assert.deepEqual(destination, { related: ["[[Existing]]", "[[New Note]]"], category: ["AI"], custom: true });
addRelatedNote(destination, "[New Note](New%20Note.md)", entry => entry === "[[New Note]]");
addRelatedNote(destination, "[[New Note]]", () => false);
assert.deepEqual(destination.related, ["[[Existing]]", "[[New Note]]"]);
const relatedList = { related: [{ preserve: true }, "[Existing](Existing.md)"] };
addRelatedNote(relatedList, "[[New Note]]", () => false);
assert.deepEqual(relatedList.related, [{ preserve: true }, "[Existing](Existing.md)", "[[New Note]]"]);
const unsupportedRelated = { related: { keep: true } };
assert.throws(() => addRelatedNote(unsupportedRelated, "[[New Note]]", () => false), /unsupported format/i);
assert.deepEqual(unsupportedRelated, { related: { keep: true } });
