export type GameSearchMatch = {
  id: number;
  name: string;
  game_type?: number;
  version_parent?: number;
};

const MAIN_GAME_TYPE = 0;
const UPDATE_GAME_TYPE = 14;

export function normalizedGameTitle(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function gameSearchScore(game: GameSearchMatch, title: string): number {
  const normalizedTitle = normalizedGameTitle(title);
  const normalizedName = normalizedGameTitle(game.name);
  let score = normalizedName === normalizedTitle ? 10_000 : 0;
  if (game.game_type === MAIN_GAME_TYPE) score += 1_000;
  if (game.game_type === UPDATE_GAME_TYPE) score -= 1_000;
  if (game.version_parent !== undefined) score -= 100;
  return score;
}

export function rankGameSearchResults<T extends GameSearchMatch>(games: T[], title: string): T[] {
  return games
    .map((game, index) => ({ game, index }))
    .sort((left, right) => gameSearchScore(right.game, title) - gameSearchScore(left.game, title) || left.index - right.index)
    .map(({ game }) => game);
}

export function mergeGameSearchResults<T extends GameSearchMatch>(mainGames: T[], searchGames: T[], title: string): T[] {
  const uniqueGames = new Map<number, T>();
  for (const game of [...mainGames, ...searchGames]) {
    if (!uniqueGames.has(game.id)) uniqueGames.set(game.id, game);
  }
  return rankGameSearchResults([...uniqueGames.values()], title);
}
