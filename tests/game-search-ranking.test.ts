import { mergeGameSearchResults, rankGameSearchResults } from "../src/game-search-ranking";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

const results = rankGameSearchResults([
  { id: 1, name: "Honkai: Star Rail - Version 3.8", game_type: 14, version_parent: 126459 },
  { id: 2, name: "Honkai: Star Rail", game_type: 0 },
  { id: 3, name: "Honkai: Star Rail - Version 3.9", game_type: 14, version_parent: 126459 }
], "Honkai - Star Rail");

assertEqual(results[0].name, "Honkai: Star Rail", "The exact main game should be first");
assertEqual(results[2].name, "Honkai: Star Rail - Version 3.9", "Update records should retain their original order");

const mergedResults = mergeGameSearchResults(
  [{ id: 2, name: "Honkai: Star Rail", game_type: 0 }],
  [{ id: 1, name: "Honkai: Star Rail - Version 3.8", game_type: 14 }, { id: 2, name: "Honkai: Star Rail", game_type: 0 }],
  "Honkai: Star Rail"
);
assertEqual(mergedResults.length, 2, "Merged results should deduplicate the main game");
assertEqual(mergedResults[0].id, 2, "A separately fetched main game should be first");

console.log("Game search ranking tests passed.");
