import { compareCharacterRatings } from "../src/characters-dashboard/character-rating";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

const characters = [
  { name: "Unrated", rating: [] },
  { name: "Three stars", rating: ["★★★"] },
  { name: "Five", rating: ["5"] },
  { name: "Five stars", rating: ["★★★★★"] }
];

characters.sort(compareCharacterRatings);
assertEqual(characters.map(character => character.name).join(", "), "Five, Five stars, Three stars, Unrated",
  "Characters should sort highest-rated first, then alphabetically, with unrated characters last");

console.log("Character rating tests passed.");
