import { timelineNoteColor } from "./timeline-cover";
import { App, Component, Notice, Modal, setIcon } from "obsidian";
import { renderTimelineTitle } from "./timeline-title";
import { AppleSchedule } from "./calendar-timeline";
import { NoteActivity, NoteTimeline } from "./note-timeline";
import { formatMinutes, resolveJottingTime, shiftJottingTime } from "./jotting-time";
import { attachJottingLinks } from "../daily-notes/jotting-links";
import { attachRelatedNotesEditor } from "./related-notes-editor";
import type { TimelineColorOptions } from "./folder-colors";
import { localDay } from "../daily-notes/today-model";

export function renderDailyTimeline(
  app: App, root: HTMLElement, scope: Component, selected: Date, notes: NoteTimeline, calendar: AppleSchedule | null,
  getCoverField: () => string = () => "cover", getTimelineColors: () => TimelineColorOptions = () => ({ folder: "", rules: [] })
): void {
  const start = new Date(selected);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const day = localDay(start);
  const section = root.createEl("section", { cls: "manager-today-section manager-daily-timeline" });
  const bar = calendar ? section.createDiv({ cls: "manager-history-day-header" }) : undefined;
  if (bar) {
    const title = bar.createEl("h2", { cls: "manager-dashboard-heading" });
    setIcon(title.createSpan({ cls: "manager-dashboard-heading-icon" }), "history");
    title.createSpan({ text: "Timeline" });
  }
  const controls = bar?.createDiv({ cls: "manager-today-actions" });
  const message = calendar ? section.createDiv({ cls: "manager-today-muted", attr: { role: "status" } }) : undefined;
  const list = section.createDiv({ cls: "manager-timeline-list" });
  let activity: NoteActivity[] = [];
  let active = true;
  let busy = false;
  let readId = 0;
  scope.register(() => { active = false; });
  scope.registerEvent(app.metadataCache.on("changed", () => draw()));
  const clock = (stamp: number) => { const date = new Date(stamp); return formatMinutes(date.getHours() * 60 + date.getMinutes()); };
  const draw = () => {
    if (!active) return;
    list.empty();
    const sourcePath = notes.monthlyPath(day);
    const { folder, rules } = getTimelineColors();
    const rows = activity.map(item => ({ entry: item, at: item.time, allDay: !!item.allDay, time: item.allDay ? "All day" : clock(item.time), label: item.label ?? item.kind, title: item.detail ?? item.display ?? item.path, path: item.path }))
      .sort((a, b) => b.at - a.at);
    for (const item of rows) {
      const color = timelineNoteColor(app, item.title, item.path, sourcePath, item.entry.relatedNotes, rules, folder);
      const row = list.createDiv({
        cls: "manager-history-stream-row" + (color ? " manager-timeline-note-color" : ""),
        attr: color ? { style: "--manager-timeline-note-color: " + color } : undefined
      });
      row.createSpan({ cls: "manager-history-time", text: item.time });
      const body = row.createDiv({ cls: "manager-history-stream-content" });
      if (item.entry.sourceRow) {
        body.addClass("manager-timeline-editable");
        const editEntry = () => {
          const modal = new Modal(app);
          modal.titleEl.setText("Edit timeline entry");
          const titleBox = modal.contentEl.createDiv({ cls: "manager-timeline-edit-title-box" });
          const title = titleBox.createEl("input", { type: "text", value: item.entry.detail ?? item.title, attr: { "aria-label": "Activity title" } });
          title.addClass("manager-timeline-edit-title");
          const editorScope = scope.addChild(new Component());
          modal.onClose = () => scope.removeChild(editorScope);
          attachJottingLinks(app, editorScope, title, titleBox, sourcePath, getCoverField);
          let relatedNotes = item.entry.relatedNotes ?? [];
          const refreshRelatedNotes = attachRelatedNotesEditor(app, editorScope, title, modal.contentEl, sourcePath,
            () => relatedNotes, links => { relatedNotes = links; });
          const times = modal.contentEl.createDiv({ cls: "manager-jotting-time" });
          const field = (label: string, value: string) => {
            const group = times.createEl("label", { cls: "manager-jotting-time-field" });
            group.createSpan({ text: label });
            return group.createEl("input", { type: "text", value, attr: { placeholder: "HH:mm" } });
          };
          const start = field("Start (24-hour)", clock(item.entry.time));
          const shiftTime = (amount: number) => {
            start.value = shiftJottingTime(start.value, amount, clock(item.entry.time));
          };
          const earlier = times.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "30 minutes earlier", "aria-label": "30 minutes earlier" } });
          setIcon(earlier, "minus");
          earlier.onclick = () => shiftTime(-30);
          const later = times.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "30 minutes later", "aria-label": "30 minutes later" } });
          setIcon(later, "plus");
          later.onclick = () => shiftTime(30);
          const actions = modal.contentEl.createDiv({ cls: "manager-today-actions" });
          if (item.entry.kind === "Logged") {
            const remove = actions.createEl("button", { attr: { title: "Delete log entry", "aria-label": "Delete log entry" } });
            setIcon(remove, "trash-2");
            remove.onclick = async () => {
              remove.disabled = true;
              try {
                await notes.deleteEntry(day, item.entry);
                modal.close();
                await readNotes();
              } catch (error) {
                new Notice(error instanceof Error ? error.message : "Could not delete timeline entry.");
                remove.disabled = false;
              }
            };
          }
          const cancel = actions.createEl("button", { attr: { title: "Cancel", "aria-label": "Cancel" } });
          setIcon(cancel, "x");
          cancel.onclick = () => modal.close();
          const save = actions.createEl("button", { cls: "mod-cta", attr: { title: "Save", "aria-label": "Save" } });
          setIcon(save, "check");
          save.onclick = async () => {
            save.disabled = true;
            title.disabled = true;
            refreshRelatedNotes();
            try {
              const selection = { day, start: start.value.trim() };
              resolveJottingTime(selection);
              await notes.editEntry(day, item.entry, title.value, selection, relatedNotes);
              modal.close();
              await readNotes();
            } catch (error) {
              new Notice(error instanceof Error ? error.message : "Could not update timeline entry.");
              save.disabled = title.disabled = false;
              refreshRelatedNotes();
            }
          };
          modal.open();
          title.focus();
        };
        const addEditDot = (cls: string, label: string) => {
          const dot = body.createEl("button", { cls, attr: { "aria-label": label, title: label } });
          dot.onclick = editEntry;
        };
        addEditDot("manager-timeline-dot", "Edit timeline entry");
      }
      body.createSpan({ cls: "manager-timeline-kind manager-today-muted", text: item.label });
      renderTimelineTitle(app, body, item.title, item.path, item.path || sourcePath);
      if (item.entry.relatedNotes?.length) {
        const related = body.createDiv({ cls: "manager-timeline-related-notes", attr: { role: "group", "aria-label": "Related notes" } });
        for (const link of item.entry.relatedNotes) renderTimelineTitle(app, related, `[[${link}]]`, "", sourcePath);
      }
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
  if (!calendar || !controls || !message) return;
  const calendarControls = () => {
    controls.empty();
    if (!calendar.supported) return;
    const label = calendar.connected ? "Refresh schedule" : "Connect Apple Calendar";
    const action = controls.createEl("button", { attr: { title: label, "aria-label": label } });
    setIcon(action, calendar.connected ? "refresh-cw" : "calendar-plus");
    action.disabled = busy;
    action.onclick = () => void loadCalendar(!calendar.connected);
    if (calendar.connected) {
      const disconnect = controls.createEl("button", { attr: { title: "Disconnect Apple Calendar", "aria-label": "Disconnect Apple Calendar" } });
      setIcon(disconnect, "unplug");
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
