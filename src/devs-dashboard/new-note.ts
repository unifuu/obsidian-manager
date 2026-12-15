export function devNoteFileName(value: string): string {
  const title = value.trim().replace(/\.md$/i, "").trimEnd();
  if (!title || title.startsWith(".") || /[\\/:*?"<>|#^\[\]\u0000-\u001f]|\.$/.test(title)) {
    throw new Error("Enter a valid note name without path or link characters.");
  }
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(title)) {
    throw new Error("Choose a different note name.");
  }
  return `${title}.md`;
}
