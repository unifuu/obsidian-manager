import { deepStrictEqual } from "node:assert";
import { bookCategoryGroups, toLibraryMedia } from "./library-model";

const first = toLibraryMedia("book", "Books/First.md", "First", { category: ["[[Topics/Fiction]]", "[History](History.md)", "Fiction"] });
const second = toLibraryMedia("book", "Books/Second.md", "Second", { category: "Fiction" });
const uncategorized = toLibraryMedia("book", "Books/Third.md", "Third", {});

deepStrictEqual(bookCategoryGroups([second, first, uncategorized]).map(group => [group.category, group.items.map(item => item.title)]), [
  ["Fiction", ["Second", "First"]],
  ["History", ["First"]],
  [undefined, ["Third"]]
]);
console.log("Book category grouping tests passed.");
