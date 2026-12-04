import assert from "node:assert/strict";
import { chaptersFromTableOfContents, syncChapterChecklist } from "../src/book-chapters";

const chapters = chaptersFromTableOfContents([
  { label: "Preface", title: "10" },
  { label: "1. Introduction", title: "34" },
  { label: "Model context", title: "36" },
  { label: "Chapter 2: Evaluation", title: "49" },
  { label: "2. Duplicate", title: "50" }
]);
assert.deepEqual(chapters, [
  { number: 1, title: "Introduction" },
  { number: 2, title: "Duplicate" }
]);

const source = "---\ntitle: Example\n---\n\n## Chapters\n\n- [x] 1. Old title\n\n## Notes\n\nKeep this text.";
assert.equal(
  syncChapterChecklist(source, [{ number: 1, title: "Introduction" }, { number: 2, title: "Evaluation" }]),
  "---\ntitle: Example\n---\n\n## Chapters\n\n- [x] 1. Introduction\n\n- [ ] 2. Evaluation\n## Notes\n\nKeep this text."
);

console.log("Book chapter tests passed.");
