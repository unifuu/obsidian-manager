export const EXPENSE_PROPERTY = "expense";

export function readExpense(value: unknown): number | undefined {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : undefined;
}

export function writeExpense(properties: Record<string, unknown>, previous: number | undefined, amount: number): void {
  const current = readExpense(properties[EXPENSE_PROPERTY]);
  if (current !== previous && current !== amount) throw new Error("The expense total changed. Reopen the Daily Planner and try again.");
  properties[EXPENSE_PROPERTY] = amount;
}
