import { localDay } from "../daily-notes/today-model";

export interface JottingTime {
  day: string;
  start: string;
}

export function formatMinutes(minutes: number): string {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

/** Default to the most recent completed half-hour. */
export function defaultJottingTime(now: Date): string {
  return formatMinutes(Math.floor((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
}

/** Move a valid clock value by a fixed number of minutes without crossing the day boundary. */
export function shiftJottingTime(clock: string, amount: number, fallback: string): string {
  const match = clock.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const base = match ? Number(match[1]) * 60 + Number(match[2]) : parseJottingClock(fallback);
  const shifted = base + amount;
  return shifted < 0 || shifted >= 1440 ? formatMinutes(base) : formatMinutes(shifted);
}

function parseJottingClock(clock: string): number {
  const match = clock.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

export function parseJottingTime(day: string, clock: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
    throw new Error("Choose a valid date and time.");
  }
  const date = new Date(day + "T" + clock + ":00");
  if (!Number.isFinite(+date) || localDay(date) !== day ||
      formatMinutes(date.getHours() * 60 + date.getMinutes()) !== clock) {
    throw new Error("Choose a valid local time.");
  }
  return +date;
}

export function resolveJottingTime(selection: JottingTime): { time: number } {
  return { time: parseJottingTime(selection.day, selection.start) };
}
