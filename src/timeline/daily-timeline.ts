import { timelineActivityNotePath, timelineNoteColor } from "./timeline-cover";
import { App, Component, Menu, Notice, Modal, setIcon } from "obsidian";
import { renderTimelineTitle } from "./timeline-title";
import { AppleSchedule } from "./calendar-timeline";
import { NoteActivity, NoteTimeline } from "./note-timeline";
import { formatMinutes, resolveJottingTime, shiftJottingTime } from "./jotting-time";
import { attachJottingLinks } from "../daily-notes/jotting-links";
import { attachRelatedNotesEditor } from "./related-notes-editor";
import type { TimelineColorOptions } from "./folder-colors";
import { localDay } from "../daily-notes/today-model";
import { activityDurations, activityNoteTotals, formatActivityDuration } from "./activity-duration";

export function renderDailyTimeline(
  app: App, root: HTMLElement, scope: Component, selected: Date, notes: NoteTimeline, calendar: AppleSchedule | null,
  getCoverField: () => string = () => "cover", getTimelineColors: () => TimelineColorOptions = () => ({ folder: "", rules: [] }),
  createLog?: () => void
): ((menu: Menu) => void) | undefined {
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
    if (createLog) {
      const actions = bar.createDiv({ cls: "manager-today-actions" });
      const button = actions.createEl("button", {
        attr: { type: "button", title: "Create a log", "aria-label": "Create a log" }
      });
      setIcon(button, "notebook-pen");
      button.onclick = createLog;
    }
  }
  const message = calendar ? section.createDiv({ cls: "manager-today-muted", attr: { role: "status" } }) : undefined;
  const totalsPanel = section.createEl("details", { cls: "manager-timeline-totals" });
  totalsPanel.createEl("summary", { text: "Summary" });
  const table = totalsPanel.createEl("table", { attr: { "aria-label": "Activity summary" } });
  const tableHeader = table.createEl("thead").createEl("tr");
  tableHeader.createEl("th", { text: "Note", attr: { scope: "col" } });
  tableHeader.createEl("th", { text: "Time", attr: { scope: "col" } });
  const totalsBody = table.createEl("tbody");
  const list = section.createDiv({ cls: "manager-timeline-list" });
  let activity: NoteActivity[] = [];
  let active = true;
  let busy = false;
  let readId = 0;
  const intervals: { from: HTMLElement; to: HTMLElement; label: HTMLElement }[] = [];
  const resizeObserver = new ResizeObserver(() => {
    const positions = intervals.map(({ from, to, label }) => {
      const upper = from.getBoundingClientRect();
      const lower = to.getBoundingClientRect();
      const midpoint = (upper.top + upper.height / 2 + lower.top + lower.height / 2) / 2;
      return midpoint - label.parentElement!.getBoundingClientRect().top;
    });
    intervals.forEach(({ label }, index) => { label.style.insetBlockStart = `${positions[index]}px`; });
  });
  scope.register(() => { active = false; resizeObserver.disconnect(); });
  scope.registerEvent(app.metadataCache.on("changed", () => draw()));
  const clock = (stamp: number) => { const date = new Date(stamp); return formatMinutes(date.getHours() * 60 + date.getMinutes()); };
  const draw = () => {
    if (!active) return;
    resizeObserver.disconnect();
    intervals.length = 0;
    list.empty();
    const sourcePath = notes.monthlyPath(day);
    const { folder, rules } = getTimelineColors();
    const rows = activity.map(item => ({ entry: item, at: item.time, allDay: !!item.allDay, time: item.allDay ? "All day" : clock(item.time), label: item.label ?? item.kind, title: item.detail ?? item.display ?? item.path, path: item.path }))
      .sort((a, b) => b.at - a.at);
    const durations = activityDurations(rows.filter(item => !item.allDay).map(item => item.at));
    const notesByStart = new Map<number, Set<string | null>>();
    let previous: { at: number; time: HTMLElement; stamp: HTMLElement } | undefined;
    for (const item of rows) {
      const color = timelineNoteColor(app, item.title, item.path, sourcePath, item.entry.relatedNotes, rules, folder);
      const row = list.createDiv({
        cls: "manager-history-stream-row" + (color ? " manager-timeline-note-color" : ""),
        attr: color ? { style: "--manager-timeline-note-color: " + color } : undefined
      });
      const time = row.createDiv({ cls: "manager-history-time" });
      const stamp = time.createSpan({ cls: "manager-timeline-start-time", text: item.time });
      resizeObserver.observe(row);
      if (!item.allDay) {
        if (previous && previous.at !== item.at) {
          const duration = durations.get(previous.at);
          if (duration !== undefined) {
            const label = previous.time.createSpan({
              cls: "manager-timeline-duration", text: formatActivityDuration(duration),
              attr: { title: "Time between the two activity starts" }
            });
            intervals.push({ from: previous.stamp, to: stamp, label });
          }
        }
        previous = { at: item.at, time, stamp };
        const paths = notesByStart.get(item.at) ?? new Set<string | null>();
        paths.add(timelineActivityNotePath(app, item.title, item.path, sourcePath, item.entry.relatedNotes ?? []));
        notesByStart.set(item.at, paths);
      }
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
      renderTimelineTitle(app, body, item.title, item.path, item.path || sourcePath, rules);
      if (item.entry.relatedNotes?.length) {
        const related = body.createDiv({ cls: "manager-timeline-related-notes", attr: { role: "group", "aria-label": "Related notes" } });
        for (const link of item.entry.relatedNotes) renderTimelineTitle(app, related, `[[${link}]]`, "", sourcePath, rules);
      }
    }
    if (!rows.length) list.createEl("p", { cls: "manager-today-muted", text: "No activity for this day yet." });
    const totals = activityNoteTotals(durations, notesByStart);
    totalsPanel.hidden = !totals.length;
    totalsBody.empty();
    for (const [path, duration] of totals) {
      const row = totalsBody.createEl("tr");
      const label = row.createEl("th", { attr: { scope: "row" } });
      if (path) {
        const color = timelineNoteColor(app, "", path, sourcePath, [], rules, folder);
        if (color) row.setAttribute("style", `--manager-timeline-note-color: ${color}`);
        renderTimelineTitle(app, label, path.split("/").pop()!.replace(/\.md$/i, ""), path, sourcePath, rules);
      } else {
        label.setText(path === null ? "Unlinked activities" : "Simultaneous activities");
      }
      row.createEl("td", { text: formatActivityDuration(duration) });
    }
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
  if (!calendar?.supported || !message) return;
  const loadCalendar = async (connect: boolean) => {
    if (busy || !active) return;
    busy = true;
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
    } finally { busy = false; }
  };
  if (calendar.connected) void loadCalendar(false);
  return menu => {
    if (!active) return;
    const connected = calendar.connected;
    menu.addItem(item => item
      .setTitle(connected ? "Refresh schedule" : "Connect Apple Calendar")
      .setIcon(connected ? "refresh-cw" : "calendar-plus")
      .setDisabled(busy)
      .onClick(() => void loadCalendar(!connected)));
    if (connected) {
      menu.addItem(item => item
        .setTitle("Disconnect Apple Calendar")
        .setIcon("unplug")
        .setDisabled(busy)
        .onClick(() => {
          if (busy || !active) return;
          calendar.connected = false;
          message.empty();
          draw();
        }));
    }
  };
}
