import assert from "node:assert/strict";
import { checkParentChain, setNoteParent, treeRows, visibleTreeRows } from "./note-tree";

const parent = { file: { path: "parent.md" } };
const child = { file: { path: "child.md" }, parentPath: parent.file.path };
const grandchild = { file: { path: "grandchild.md" }, parentPath: child.file.path };
const orphan = { file: { path: "orphan.md" }, parentPath: "missing.md" };
const sibling = { file: { path: "sibling.md" }, parentPath: parent.file.path };
const notes = [grandchild, orphan, parent, sibling, child];
const rows = (matches = notes) => treeRows(notes, matches).map(({ note, depth }) => [note.file.path, depth]);
assert.deepEqual(rows(), [["orphan.md", 0], ["parent.md", 0], ["sibling.md", 1], ["child.md", 1], ["grandchild.md", 2]]);
assert.deepEqual(rows([grandchild]), [["parent.md", 0], ["child.md", 1], ["grandchild.md", 2]]);
const fullTree = treeRows(notes, notes);
assert.deepEqual(visibleTreeRows(fullTree, new Set([parent.file.path])).map(row => [row.note.file.path, row.hasChildren]),
  [["orphan.md", false], ["parent.md", true]]);
assert.deepEqual(visibleTreeRows(fullTree, new Set([child.file.path])).map(row => row.note.file.path),
  ["orphan.md", "parent.md", "sibling.md", "child.md"]);
const cyclic = [
  { file: { path: "a.md" }, parentPath: "b.md" },
  { file: { path: "b.md" }, parentPath: "a.md" }
];
assert.deepEqual(treeRows(cyclic, cyclic).map(row => row.depth), [0, 1]);

const properties: Record<string, unknown> = { parent: ["[[Previous]]"], related: ["[[Keep]]"], custom: true };
setNoteParent(properties, "[[Next]]");
assert.deepEqual(properties, { parent: ["[[Next]]"], related: ["[[Keep]]"], custom: true });
const scalar: Record<string, unknown> = {};
setNoteParent(scalar, "[[Next]]");
assert.deepEqual(scalar, { parent: "[[Next]]" });
assert.throws(() => setNoteParent({ parent: { keep: true } }, "[[Next]]"), /unsupported format/i);

void (async () => {
  const nextParent = async (note: typeof parent & { parentPath?: string }) =>
    notes.find(candidate => candidate.file.path === note.parentPath) ?? null;
  await checkParentChain(orphan, grandchild, nextParent);
  await assert.rejects(checkParentChain(parent, grandchild, nextParent), /cycle/i);
  await assert.rejects(checkParentChain(child, child, nextParent), /cycle/i);
})();
