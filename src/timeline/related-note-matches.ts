const wikiLinkPattern = /\[\[([^\[\]\r\n]+)\]\]/g;
const word = /[\p{L}\p{N}\p{M}_]/u;
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

export function wikiLinkContents(text: string): string[] {
  return Array.from(text.matchAll(wikiLinkPattern), match => match[1]);
}

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

function mentions(text: string, label: string): boolean {
  if (label.length < 2 || !/[\p{L}\p{N}]/u.test(label)) return false;
  const last = label[label.length - 1];
  for (let start = text.indexOf(label); start >= 0; start = text.indexOf(label, start + 1)) {
    const end = start + label.length;
    const left = !word.test(label[0]) || unspaced.test(label[0]) || !word.test(text[start - 1] ?? "");
    const right = !word.test(last) || unspaced.test(last) || !word.test(text[end] ?? "");
    if (left && right) return true;
  }
  return false;
}

/** Match complete title or alias phrases in the unlinked part of the draft. */
export function suggestRelatedNotes<T>(
  draft: string, candidates: Iterable<{ note: T; labels: readonly string[] }>, limit = 3
): T[] {
  const text = normalize(draft.replace(wikiLinkPattern, "\n\0\n"));
  if (!text) return [];
  const matches: { note: T; length: number }[] = [];
  for (const { note, labels } of candidates) {
    let length = 0;
    for (const label of labels) {
      const normalized = normalize(label);
      if (normalized.length > length && mentions(text, normalized)) length = normalized.length;
    }
    if (length) matches.push({ note, length });
  }
  return matches.sort((a, b) => b.length - a.length).slice(0, limit).map(match => match.note);
}
