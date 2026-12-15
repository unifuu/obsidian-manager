import assert from "node:assert/strict";
import { categoryKey, noteCategories } from "./categories";

assert.deepEqual(noteCategories("Distributed", ["Backend", "System Design"]), ["Distributed"]);
assert.deepEqual(noteCategories(["[[Topics/Networking|Networks]]", "[Storage](./Storage.md)"], ["Backend"]), ["Networks", "Storage"]);
assert.deepEqual(noteCategories([], ["Frontend", "System Design"]), ["System Design"]);
assert.deepEqual(noteCategories(undefined, ["AI", "Models"]), ["AI"]);
assert.deepEqual(noteCategories(undefined, []), ["Uncategorized"]);
assert.equal(categoryKey("System Design"), categoryKey("SYSTEM DESIGN"));
