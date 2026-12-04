import { preferredTraditionalChineseTitle } from "../src/traditional-chinese";

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

assertEqual(
  preferredTraditionalChineseTitle({ "zh-hk": { value: "香港書名" }, "zh-tw": { value: "臺灣書名" }, zh: { value: "简体书名" } }),
  "香港書名",
  "Hong Kong labels should take priority"
);
assertEqual(
  preferredTraditionalChineseTitle({ "zh-tw": { value: "臺灣書名" }, zh: { value: "简体书名" } }),
  "臺灣書名",
  "Taiwan labels should be used when no Hong Kong label exists"
);
assertEqual(
  preferredTraditionalChineseTitle({ zh: { value: "窄门" } }),
  "窄門",
  "Simplified Chinese labels should convert to Traditional Chinese"
);
assertEqual(preferredTraditionalChineseTitle(undefined), undefined, "Missing Chinese labels should not create an alias");

console.log("Traditional Chinese title tests passed.");
