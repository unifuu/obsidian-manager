interface RootNote {
  basename: string;
}

interface NoteRules {
  noteRelationMappings: { property: string; targetFolder: string }[];
  questionNoteTargetFolder: string;
  nounNoteTargetFolder: string;
}

export function planRootNoteMoves<T extends RootNote>(
  notes: T[],
  rules: NoteRules,
  isReferenced: (property: string, note: T) => boolean,
  isDevelopmentNote: (note: T) => boolean = () => false
): { note: T; category: "property" | "type" | "question" | "noun"; targetFolder: string }[] {
  const plan: { note: T; category: "property" | "type" | "question" | "noun"; targetFolder: string }[] = [];
  const folder = (value: string) => value.trim().replace(/\/+$/, "");
  for (const note of notes) {
    const mapping = rules.noteRelationMappings.find((rule) =>
      rule.property.trim() && folder(rule.targetFolder) && isReferenced(rule.property.trim(), note));
    if (mapping) plan.push({ note, category: "property", targetFolder: folder(mapping.targetFolder) });
    else if (isDevelopmentNote(note)) plan.push({ note, category: "type", targetFolder: "💻 Devs" });
    else if (/[?？]$/.test(note.basename)) plan.push({ note, category: "question", targetFolder: folder(rules.questionNoteTargetFolder) });
    else plan.push({ note, category: "noun", targetFolder: folder(rules.nounNoteTargetFolder) });
  }
  const order = { property: 0, type: 1, question: 2, noun: 3 };
  return plan.sort((a, b) => order[a.category] - order[b.category]);
}

export function isDevelopmentNoteType(value: unknown): boolean {
  const values = Array.isArray(value) ? value : [value];
  return values.some((item) => {
    if (typeof item !== "string") return false;
    const trimmed = item.trim();
    const link = trimmed.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/)?.[1] ?? trimmed;
    const type = link.split("/").pop()?.trim().toLocaleLowerCase();
    return type === "💻" || type === "dev";
  });
}
