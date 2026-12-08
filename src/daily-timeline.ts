import { App, Component, Notice, TFile, setIcon } from "obsidian";
import { AppleSchedule } from "./calendar-timeline";
import { NoteActivity, NoteTimeline } from "./note-timeline";
import { localDay } from "./today-model";

export function renderDailyTimeline(app: App, root: HTMLElement, scope: Component, selected: Date, notes: NoteTimeline, calendar: AppleSchedule): void {
  const start = new Date(selected);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const day = localDay(start);
  const section = root.createEl("section", { cls: "manager-today-section manager-daily-timeline" });
  const bar = section.createDiv({ cls: "manager-history-day-header" });
  const title = bar.createEl("h2", { cls: "manager-dashboard-heading" });
  setIcon(title.createSpan({ cls: "manager-dashboard-heading-icon" }), "history");
  title.createSpan({ text: "Timeline" });
  const controls = bar.createDiv({ cls: "manager-today-actions" });
  const message = section.createDiv({ cls: "manager-today-muted", attr: { role: "status" } });
  const list = section.createDiv({ cls: "manager-timeline-list" });
  let activity: NoteActivity[] = [];
  let active = true;
  let busy = false;
  let readId = 0;
  scope.register(() => { active = false; });
  const clock = (stamp: number) => new Date(stamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const draw = () => {
    if (!active) return;
    list.empty();
    const rows = [
      ...activity.map(item => ({ at: item.time, allDay: !!item.allDay, time: item.allDay ? "All day" : clock(item.time), label: item.label ?? item.kind, title: item.display ?? item.detail ?? item.path, path: item.path }))
    ].sort((a, b) => Number(b.allDay) - Number(a.allDay) || b.at - a.at);
    for (const item of rows) {
      const row = list.createDiv({ cls: "manager-history-stream-row" });
      row.createSpan({ cls: "manager-history-time", text: item.time });
      const body = row.createDiv({ cls: "manager-history-stream-content" });
      body.createSpan({ cls: "manager-timeline-kind manager-today-muted", text: item.label });
      if (item.path) {
        const file = app.vault.getAbstractFileByPath(item.path);
        if (file instanceof TFile) {
          const button = body.createEl("button", { text: item.title, cls: "manager-timeline-link", attr: { title: item.path } });
          button.onclick = () => void app.workspace.getLeaf(true).openFile(file);
          continue;
        }
      }
      body.createSpan({ text: item.title });
    }
    if (!rows.length) list.createEl("p", { cls: "manager-today-muted", text: "No activity for this day yet." });
  };
  const readNotes = async () => {
    const id = ++readId;
    try {
      const result = await notes.read(day);
      if (id === readId) { activity = result; draw(); }
    } catch { if (active) new Notice("Could not read the note activity timeline."); }
  };
  scope.register(notes.subscribe(changed => { if (changed === day) void readNotes(); }));
  void readNotes();
  const calendarControls = () => {
    controls.empty();
    if (!calendar.supported) return;
    const action = controls.createEl("button", { text: calendar.connected ? "Refresh schedule" : "Connect Apple Calendar" });
    action.disabled = busy;
    action.onclick = () => void loadCalendar(!calendar.connected);
    if (calendar.connected) {
      const disconnect = controls.createEl("button", { text: "Disconnect" });
      disconnect.disabled = busy;
      disconnect.onclick = () => { calendar.connected = false; message.empty(); calendarControls(); draw(); };
    }
  };
  const loadCalendar = async (connect: boolean) => {
    if (busy || !active) return;
    busy = true;
    calendarControls();
    message.setText("Reading Apple Calendar…");
    try {
      const result = await calendar.read(+start, +end, connect);
      if (!active) return;
      if (connect) calendar.connected = true;
      message.empty();
      draw();
      try { await notes.saveSchedule(day, result); await readNotes(); }
      catch { if (active) message.setText("Schedule loaded, but its Markdown copy could not be saved."); }
    } catch (error) {
      if (active) { draw(); message.setText(error instanceof Error ? error.message : "Could not read Apple Calendar."); }
    } finally { busy = false; if (active) calendarControls(); }
  };
  calendarControls();
  if (calendar.connected) void loadCalendar(false);
}
