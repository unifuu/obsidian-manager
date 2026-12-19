import { Frontmatter, isGameNote } from "./matching";

export function gameNoteFilename(title: string): string {
  const basename = title.replace(/:/g, " - ").replace(/[<>"/\\|?*#[\]^]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "");
  if (!basename) throw new Error("This game title cannot be used as a note filename.");
  return basename + ".md";
}

export function gameTemplateProperties(parsed: unknown, title: string): Frontmatter {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !isGameNote(parsed as Frontmatter)) {
    throw new Error("The game template must contain game note frontmatter.");
  }
  return { ...parsed, title };
}
