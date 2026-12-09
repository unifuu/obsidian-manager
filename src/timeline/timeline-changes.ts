export interface Change { kind: "Checked" | "Reopened"; detail: string; }
interface TaskCount { open: number; done: number; }
export interface Snapshot { tasks: Map<string, TaskCount>; }

export function snapshot(source: string): Snapshot {
  const tasks = new Map<string, TaskCount>();
  let inTasks = false, fence = "";
  let properties = /^---[ \t]*\r?\n/.test(source);
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (properties) {
      if (index && /^(---|\.\.\.)\s*$/.test(line)) properties = false;
      continue;
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = "";
      continue;
    }
    if (fence) continue;
    if (/^ {0,3}#{1,2}\s/.test(line)) inTasks = /^ {0,3}##[ \t]+📋[ \t]+Tasks[ \t]*#*\s*$/.test(line);
    if (!inTasks) continue;
    const task = line.match(/^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/);
    if (!task) continue;
    const text = task[2].replace(/^~~(.+)~~$/, "$1");
    const count = tasks.get(text) ?? { open: 0, done: 0 };
    count[task[1] === " " ? "open" : "done"]++;
    tasks.set(text, count);
  }
  return { tasks };
}

export function changes(before: Snapshot, after: Snapshot): Change[] {
  const result: Change[] = [];
  for (const [text, current] of after.tasks) {
    const old = before.tasks.get(text);
    if (!old) continue;
    const checked = Math.min(old.open - current.open, current.done - old.done);
    const reopened = Math.min(old.done - current.done, current.open - old.open);
    for (let i = 0; i < checked; i++) result.push({ kind: "Checked", detail: text });
    for (let i = 0; i < reopened; i++) result.push({ kind: "Reopened", detail: text });
  }
  return result;
}
