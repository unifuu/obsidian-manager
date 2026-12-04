import assert from "node:assert/strict";
import { DEFAULT_TEXT_NORMALIZATION_RULES, normalizeFullWidthCharacters } from "../src/text-normalization";

assert.deepEqual(DEFAULT_TEXT_NORMALIZATION_RULES, [
  { from: "　", to: " " },
  { from: "ー", to: "-" },
  { from: "：", to: ":" },
  { from: "！", to: "!" },
  { from: "？", to: "?" },
  { from: "＞", to: ">" },
  { from: "”", to: "\"" },
  { from: "’", to: "'" },
  { from: "＠", to: "@" }
]);
assert.equal(
  normalizeFullWidthCharacters("　ー データベース： 何？ ＞ ” ’ ＠", DEFAULT_TEXT_NORMALIZATION_RULES),
  " - データベース: 何? > \" ' @"
);

console.log("Text normalization tests passed.");
