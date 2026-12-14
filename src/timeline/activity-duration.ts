export function activityDurations(starts: readonly number[]): Map<number, number> {
  const times = [...new Set(starts.filter(Number.isFinite))].sort((a, b) => a - b);
  const durations = new Map<number, number>();
  for (let index = 1; index < times.length; index++) {
    durations.set(times[index], times[index] - times[index - 1]);
  }
  return durations;
}

export function formatActivityDuration(milliseconds: number): string {
  const elapsed = Math.floor(milliseconds / 60_000);
  const hours = Math.floor(elapsed / 60);
  const minutes = elapsed % 60;
  return [hours ? `${hours}h` : "", minutes ? `${minutes}m` : ""].filter(Boolean).join(" ") || "<1m";
}

export function activityNoteTotals(
  durations: ReadonlyMap<number, number>, notesByStart: ReadonlyMap<number, ReadonlySet<string | null>>
): [string | null | undefined, number][] {
  const totals = new Map<string | null | undefined, number>();
  for (const [end, duration] of durations) {
    const paths = notesByStart.get(end - duration);
    // null is an unlinked activity, and undefined is a shared interval across notes.
    const path = paths && paths.size > 1 ? undefined : paths?.values().next().value ?? null;
    totals.set(path, (totals.get(path) ?? 0) + duration);
  }
  return [...totals].sort(([a, aTime], [b, bTime]) => bTime - aTime || (a ?? "").localeCompare(b ?? ""));
}
