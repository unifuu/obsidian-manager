interface NoteNode {
  file: { path: string };
  parentPath?: string;
}

export interface TreeRow<T> {
  note: T;
  depth: number;
}

export function treeRows<T extends NoteNode>(notes: readonly T[], matches: readonly T[]): TreeRow<T>[] {
  const byPath = new Map(notes.map(note => [note.file.path, note]));
  const included = new Set<string>();
  for (const match of matches) {
    let note: T | undefined = match;
    while (note && !included.has(note.file.path)) {
      included.add(note.file.path);
      note = note.parentPath ? byPath.get(note.parentPath) : undefined;
    }
  }

  const children = new Map<string | undefined, T[]>();
  for (const note of notes) {
    if (!included.has(note.file.path)) continue;
    const parent = note.parentPath && included.has(note.parentPath) ? note.parentPath : undefined;
    const siblings = children.get(parent);
    if (siblings) siblings.push(note);
    else children.set(parent, [note]);
  }

  const result: TreeRow<T>[] = [];
  const visit = (root: T) => {
    const pending = [{ note: root, depth: 0 }];
    while (pending.length) {
      const row = pending.pop()!;
      const path = row.note.file.path;
      if (!included.delete(path)) continue;
      result.push(row);
      const branches = children.get(path) ?? [];
      for (let index = branches.length - 1; index >= 0; index--) {
        pending.push({ note: branches[index], depth: row.depth + 1 });
      }
    }
  };
  for (const root of children.get(undefined) ?? []) visit(root);
  // Notes in an existing cycle still need a visible row.
  for (const note of notes) {
    if (included.has(note.file.path)) visit(note);
  }
  return result;
}

export function visibleTreeRows<T extends NoteNode>(rows: readonly TreeRow<T>[], collapsed: ReadonlySet<string>) {
  const visible: (TreeRow<T> & { hasChildren: boolean })[] = [];
  let hiddenBelow: number | undefined;
  for (const [index, row] of rows.entries()) {
    if (hiddenBelow !== undefined && row.depth > hiddenBelow) continue;
    const hasChildren = (rows[index + 1]?.depth ?? -1) > row.depth;
    visible.push({ ...row, hasChildren });
    hiddenBelow = hasChildren && collapsed.has(row.note.file.path) ? row.depth : undefined;
  }
  return visible;
}

export async function checkParentChain<T>(child: T, parent: T, nextParent: (note: T) => Promise<T | null>): Promise<void> {
  const visited = new Set([child]);
  let current: T | null = parent;
  while (current !== null) {
    if (visited.has(current)) throw new Error("This parent would create a cycle in the Devs tree.");
    visited.add(current);
    current = await nextParent(current);
  }
}

export function setNoteParent(properties: Record<string, unknown>, link: string): void {
  const current = properties.parent;
  if (current != null && typeof current !== "string" && !Array.isArray(current)) {
    throw new Error("This note's parent property uses an unsupported format.");
  }
  properties.parent = Array.isArray(current) ? [link] : link;
}
