export type DevsProperty = "category" | "parent" | "related";

export interface PropertySnapshot {
  present: boolean;
  value: unknown;
}

export function propertySnapshot(properties: Record<string, unknown>, key: DevsProperty): PropertySnapshot {
  return {
    present: Object.prototype.hasOwnProperty.call(properties, key),
    value: structuredClone(properties[key])
  };
}

export function sameProperty(left: PropertySnapshot, right: PropertySnapshot): boolean {
  return left.present === right.present && JSON.stringify(left.value) === JSON.stringify(right.value);
}

export function restoreProperty(
  properties: Record<string, unknown>, key: DevsProperty, before: PropertySnapshot, after: PropertySnapshot
): void {
  const current = propertySnapshot(properties, key);
  if (sameProperty(current, before)) return;
  if (!sameProperty(current, after)) throw new Error(`The ${key} property has changed since this edit.`);
  if (before.present) properties[key] = before.value;
  else delete properties[key];
}
