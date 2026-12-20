import type { Component } from "obsidian";
import type { NoteActivity, NoteTimeline } from "./note-timeline";

export interface TimelineReminderRow {
  bind(day: string, entry: NoteActivity, button: HTMLButtonElement): void;
}

export function bindLatestReminderRow(
  scope: Component, notes: NoteTimeline, reopen: (entry: NoteActivity, day: string, button: HTMLButtonElement) => void
): TimelineReminderRow {
  let active = true;
  let revision = 0;
  let pending: number | undefined;
  let latest: NoteActivity | undefined;
  const rows = new Map<string, { entry: NoteActivity; button: HTMLButtonElement }>();
  const setVisibility = (entry: NoteActivity, button: HTMLButtonElement) => {
    button.hidden = !latest || entry.time !== latest.time || entry.sourceRow !== latest.sourceRow;
  };
  const refresh = async () => {
    const expected = ++revision;
    let log: NoteActivity | undefined;
    try { log = await notes.latestLog(); } catch { /* The Timeline handles unreadable notes. */ }
    if (!active || revision !== expected) return;
    latest = log;
    for (const { entry, button } of rows.values()) setVisibility(entry, button);
  };
  scope.register(notes.subscribe(() => {
    window.clearTimeout(pending);
    pending = window.setTimeout(() => void refresh(), 60);
  }));
  scope.register(() => {
    active = false;
    window.clearTimeout(pending);
    rows.clear();
  });
  void refresh();
  return {
    bind(day, entry, button) {
      rows.set(day, { entry, button });
      setVisibility(entry, button);
      button.onclick = () => reopen(entry, day, button);
    }
  };
}
