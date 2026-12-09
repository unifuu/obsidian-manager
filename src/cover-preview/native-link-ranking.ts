import type { Plugin } from "obsidian";
import { NativeLinkMatch, rankNativeLinkMatches } from "./link-ranking";

type FileSuggestionMethod = (request: unknown, query: string) => Promise<NativeLinkMatch[] | null>;
interface NativeManager {
  getFileSuggestions?: FileSuggestionMethod;
  getSuggestionsAsync?: unknown;
}

/**
 * Obsidian's internal link manager is shared by the editor and property inputs.
 * Rank only ordinary file suggestions before its native score sort, so clicks,
 * keyboard navigation, aliases, headings and block links keep native handling.
 * Feature-detect the internal API and leave unfamiliar versions untouched.
 */
export function registerNativeLinkRanking(plugin: Plugin): void {
  const workspace = plugin.app.workspace as unknown as {
    editorSuggest?: { suggests?: { suggestManager?: NativeManager }[] };
  };
  const suggestions = workspace.editorSuggest?.suggests;
  if (!Array.isArray(suggestions)) return;
  const manager = suggestions.find(suggest =>
    typeof suggest.suggestManager?.getFileSuggestions === "function" &&
    typeof suggest.suggestManager?.getSuggestionsAsync === "function")?.suggestManager;
  if (!manager) return;
  const proto = Object.getPrototypeOf(manager) as NativeManager | null;
  const original = proto?.getFileSuggestions;
  if (!proto || typeof original !== "function") return;
  const patched: FileSuggestionMethod = async function (this: NativeManager, request, query) {
    const items = await original.call(this, request, query);
    if (!Array.isArray(items) || typeof query !== "string" || !items.every(item =>
      item && typeof item.score === "number" && ["file", "alias", "linktext"].includes(item.type) &&
      (!item.file || (typeof item.file.basename === "string" && typeof item.file.stat?.mtime === "number")))) return items;
    try {
      const ranked = rankNativeLinkMatches(items, query, plugin.app.workspace.getLastOpenFiles());
      // Native editor/property callers sort again by score; encode the actual
      // ordering in fresh objects instead of rearranging rendered DOM nodes.
      return ranked.map((item, index) => ({ ...item, score: ranked.length - index }));
    } catch {
      return items;
    }
  };
  proto.getFileSuggestions = patched;
  plugin.register(() => {
    if (proto.getFileSuggestions === patched) proto.getFileSuggestions = original;
  });
}
