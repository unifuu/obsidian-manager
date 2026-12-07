export function journalDate(name: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(name)) return null;
  const date = new Date(name + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === name ? date : null;
}

export function journalTitle(name: string): string {
  const date = journalDate(name);
  return date ? new Intl.DateTimeFormat("en-US", {
    weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC"
  }).format(date) : name;
}

export function compareJournalNames(a: string, b: string): number {
  const first = journalDate(a)?.getTime();
  const second = journalDate(b)?.getTime();
  if (first !== undefined && second !== undefined) return second - first;
  if (first !== undefined) return -1;
  if (second !== undefined) return 1;
  return b.localeCompare(a);
}
