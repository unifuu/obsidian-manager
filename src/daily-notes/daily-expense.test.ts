import { deepStrictEqual, strictEqual, throws } from "node:assert";
import { EXPENSE_PROPERTY, readExpense, writeExpense } from "./daily-expense";

strictEqual(readExpense("12.50"), 12.5);
strictEqual(readExpense(0), 0);
for (const invalid of [undefined, "", " ", -1, Infinity, "unknown", true]) {
  strictEqual(readExpense(invalid), undefined);
}

const properties: Record<string, unknown> = { title: "Example", tags: ["daily"], "🛒": 7 };
writeExpense(properties, undefined, 12.5);
deepStrictEqual(properties, { title: "Example", tags: ["daily"], "🛒": 7, expense: 12.5 });
writeExpense(properties, undefined, 12.5);
throws(() => writeExpense(properties, 0, 25), /expense total changed/);
strictEqual(properties[EXPENSE_PROPERTY], 12.5);
writeExpense(properties, 12.5, 0);
strictEqual(properties[EXPENSE_PROPERTY], 0);
console.log("Daily expense tests passed.");
