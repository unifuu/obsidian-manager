import { deepStrictEqual, equal } from "node:assert/strict";
import { toScheduleItem } from "../schedule/schedule-model";
import { markMovieWatched, mediaBreakdown, progressPercent, toLibraryMedia } from "./library-model";

const anime = { type: ["[[📺]]"], status: "watching", episodes: 12, progress: 3, category: ["[[Series]]"], start: "2026-12-01", target: "2026-12-20" };
const movie = { type: "[[🎬]]", status: false, director: ["[[Director]]"], start: "2026-12-10", target: "2026-12-21", custom: "keep" };
const animeItem = toLibraryMedia("anime", "Anime/Example.md", "Example", anime);
const movieItem = toLibraryMedia("movie", "Movies/Feature.md", "Feature", movie);

equal(animeItem.status, "playing");
deepStrictEqual(animeItem.categories, ["Series"]);
equal(progressPercent(animeItem), 25);
deepStrictEqual(movieItem.creators, ["Director"]);
equal(progressPercent(movieItem), undefined);
deepStrictEqual(mediaBreakdown([animeItem, movieItem]).map(({ kind, total }) => [kind, total]),
  [["game", 0], ["book", 0], ["anime", 1], ["movie", 1]]);
equal(toScheduleItem(animeItem.path, animeItem.title, anime)?.lane, "anime");
equal(toScheduleItem(movieItem.path, movieItem.title, movie)?.lane, "movies");
const watched = { ...movie };
markMovieWatched(watched, "2026-12-15");
deepStrictEqual(watched, {
  type: "[[🎬]]", custom: "keep", director: ["[[Director]]"], status: true,
  finished: "2026-12-15", history: ["2026-12-10/2026-12-15"]
});
