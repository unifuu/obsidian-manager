import assert from "node:assert/strict";
import { propertySnapshot, restoreProperty, sameProperty } from "./note-undo";

const note: Record<string, unknown> = { category: ["AI"], custom: "original" };
const before = propertySnapshot(note, "parent");
note.parent = "[[Parent]]";
const after = propertySnapshot(note, "parent");
note.custom = "edited elsewhere";
restoreProperty(note, "parent", before, after);
assert.deepEqual(note, { category: ["AI"], custom: "edited elsewhere" });
restoreProperty(note, "parent", before, after);
assert.equal(sameProperty(before, propertySnapshot({ parent: null }, "parent")), false);

const links: { related: string | string[] } = { related: "[[Existing]]" };
const originalLinks = propertySnapshot(links, "related");
const added = ["[[Existing]]", "[[Added]]"];
links.related = added;
const newLinks = propertySnapshot(links, "related");
added.push("[[Added elsewhere]]");
assert.throws(() => restoreProperty(links, "related", originalLinks, newLinks), /changed since this edit/);
assert.deepEqual(links.related, ["[[Existing]]", "[[Added]]", "[[Added elsewhere]]"]);
links.related = ["[[Existing]]", "[[Added]]"];
restoreProperty(links, "related", originalLinks, newLinks);
assert.equal(links.related, "[[Existing]]");
