interface LinkCandidate {
  basename: string;
  path: string;
  stat: { mtime: number };
}

export function recentFileComparator(recentPaths: readonly string[] = []): (a: LinkCandidate, b: LinkCandidate) => number {
  const order = new Map(recentPaths.map((path, index) => [path, index]));
  return (a, b) => {
    const openOrder = (order.get(a.path) ?? Infinity) - (order.get(b.path) ?? Infinity);
    return openOrder || b.stat.mtime - a.stat.mtime;
  };
}

/** Use contiguous title matches when possible; only broaden the search when necessary. */
function preferLiteralMatches<T>(
  items: readonly T[], query: string, title: (item: T) => string, path: (item: T) => string
): readonly T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  const titleMatches = items.filter(item => title(item).toLowerCase().includes(normalized));
  if (titleMatches.length) return titleMatches;
  const pathMatches = items.filter(item => path(item).toLowerCase().includes(normalized));
  return pathMatches.length ? pathMatches : items;
}

/** Filter by relevance, then sort matching notes solely by recency. */
export function rankLinkCandidates<T extends LinkCandidate>(
  files: readonly T[], query: string, search: (text: string) => { score: number } | null, limit = 12,
  recentPaths: readonly string[] = []
): T[] {
  const normalized = query.trim().toLowerCase();
  const recent = recentFileComparator(recentPaths);
  const candidates = files.filter(file => !normalized || file.basename.toLowerCase().includes(normalized) ||
    file.path.toLowerCase().includes(normalized) || !!search(file.basename) || !!search(file.path));
  return [...preferLiteralMatches(candidates, query, file => file.basename, file => file.path)]
    .sort((a, b) => recent(a, b) || a.path.localeCompare(b.path)).slice(0, limit);
}

export interface NativeLinkMatch {
  type: string;
  file?: LinkCandidate | null;
  path?: string;
  alias?: string;
  score: number;
  downranked?: boolean;
}

/** Native search has already filtered the candidates. Preserve their payloads. */
export function rankNativeLinkMatches<T extends NativeLinkMatch>(
  items: readonly T[], query: string, recentPaths: readonly string[] = []
): T[] {
  const recent = recentFileComparator(recentPaths);
  const matches = preferLiteralMatches(items, query, item => item.type === "alias" ? item.alias ?? "" : item.file?.basename ?? "",
    item => item.file?.path ?? item.path ?? "");
  return [...matches].sort((a, b) =>
    Number(!!a.downranked) - Number(!!b.downranked) ||
    Number(!a.file) - Number(!b.file) ||
    (a.file && b.file ? recent(a.file, b.file) || a.file.path.localeCompare(b.file.path) : 0));
}
