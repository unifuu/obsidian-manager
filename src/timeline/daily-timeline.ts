import { latestTimelineLog } from "./latest-timeline-log";
import type { TimelineReminderRow } from "./timeline-reminder-row";
import { timelineActivityNotePath, timelineNoteColor } from "./timeline-cover";
import { App, Component, Menu, Notice, Modal, setIcon } from "obsidian";
import { renderTimelineTitle } from "./timeline-title";
import { AppleSchedule } from "./calendar-timeline";
import { NoteActivity, NoteTimeline } from "./note-timeline";
import { formatMinutes, resolveJottingTime, shiftJottingTime } from "./jotting-time";
import { attachJottingLinks } from "../daily-notes/jotting-links";
import type { TimelineColorOptions } from "./folder-colors";
import { localDay } from "../daily-notes/today-model";
import { activityDurations, activityNoteTotals, formatActivityDuration } from "./activity-duration";

export function renderDailyTimeline(
  app: App, root: HTMLElement, scope: Component, selected: Date, notes: NoteTimeline, calendar: AppleSchedule | null,
  getCoverField: () => string = () => "cover", getTimelineColors: () => TimelineColorOptions = () => ({ folder: "", rules: [] }),
  createLog?: () => void, openFocusReview?: () => void, reminder?: TimelineReminderRow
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
    if (createLog || openFocusReview) {
      const actions = bar.createDiv({ cls: "manager-today-actions" });
      if (openFocusReview) {
        const review = actions.createEl("button", { text: "Focus review", attr: { type: "button" } });
        review.onclick = openFocusReview;
      }
      if (createLog) {
        const button = actions.createEl("button", {
          attr: { type: "button", title: "Create a log", "aria-label": "Create a log" }
        });
        setIcon(button, "notebook-pen");
        button.onclick = createLog;
      }
    }
  }
  const message = calendar ? section.createDiv({ cls: "manager-today-muted", attr: { role: "status" } }) : undefined;
  const totalsPanel = section.createEl("details", { cls: "manager-timeline-totals" });
  totalsPanel.createEl("summary", { text: "Summary" });
  let groupTotalsByColor = false;
  const totalsControls = totalsPanel.createDiv({ cls: "manager-timeline-totals-controls" });
  const totalsGroupToggle = totalsControls.createDiv({ cls: "manager-timeline-group-toggle" });
  totalsGroupToggle.createSpan({ text: "Group by color" });
  const totalsGroupInput = totalsGroupToggle.createEl("button", {
    cls: "manager-group-color-switch",
    attr: { type: "button", role: "switch", "aria-checked": "false", "aria-label": "Group by color" }
  });
  totalsGroupInput.onclick = () => {
    groupTotalsByColor = !groupTotalsByColor;
    totalsGroupInput.setAttribute("aria-checked", String(groupTotalsByColor));
    draw();
  };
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
    const sourcePath = notes.dailyPath(day);
    const { folder, rules } = getTimelineColors();
    const rows = activity.map(item => ({ entry: item, at: item.time, allDay: !!item.allDay, time: item.allDay ? "All day" : clock(item.time), label: item.label ?? item.kind, title: item.detail ?? item.display ?? item.path, path: item.path }))
      .sort((a, b) => b.at - a.at);
    const reminderLog = reminder ? latestTimelineLog(activity) : undefined;
    const durations = activityDurations(rows.filter(item => !item.allDay).map(item => item.at));
    const notesByStart = new Map<number, Set<string | null>>();
    let previous: { at: number; time: HTMLElement; stamp: HTMLElement } | undefined;
    for (const item of rows) {
      const color = timelineNoteColor(app, item.title, item.path, sourcePath, item.entry.relatedNotes, rules, folder);
      const multiline = /[\r\n]/.test(item.title);
      const row = list.createDiv({
        cls: "manager-history-stream-row" + (color ? " manager-timeline-note-color" : "") + (multiline ? " manager-timeline-multiline" : ""),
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
          modal.modalEl.addClass("manager-timeline-edit-modal");
          modal.titleEl.setText("Edit timeline entry");
          const content = modal.contentEl;
          content.addClass("manager-timeline-edit-content");
          const titleField = content.createDiv({ cls: "manager-timeline-edit-field" });
          titleField.createEl("label", { text: "Activity", attr: { for: "manager-timeline-edit-title" } });
          const titleBox = titleField.createDiv({ cls: "manager-timeline-edit-title-box" });
          const initialTitle = item.entry.detail ?? item.title;
          const title = item.entry.kind === "Logged"
            ? titleBox.createEl("textarea", { attr: { id: "manager-timeline-edit-title", rows: "4" } })
            : titleBox.createEl("input", { type: "text", attr: { id: "manager-timeline-edit-title" } });
          title.value = initialTitle;
          title.addClass("manager-timeline-edit-title");
          const editorScope = scope.addChild(new Component());
          modal.onClose = () => scope.removeChild(editorScope);
          attachJottingLinks(app, editorScope, title, titleBox, sourcePath, getCoverField);
          const times = content.createDiv({ cls: "manager-timeline-edit-time" });
          const timeField = times.createDiv({ cls: "manager-timeline-edit-time-field" });
          timeField.createEl("label", { text: "Start time", attr: { for: "manager-timeline-edit-start" } });
          const timeControls = timeField.createDiv({ cls: "manager-timeline-edit-time-controls" });
          const start = timeControls.createEl("input", { type: "text", value: clock(item.entry.time), attr: { id: "manager-timeline-edit-start", placeholder: "HH:mm", inputmode: "numeric", "aria-label": "Start time in 24-hour format" } });
          const shiftTime = (amount: number) => {
            start.value = shiftJottingTime(start.value, amount, clock(item.entry.time));
          };
          const earlier = timeControls.createEl("button", { cls: "manager-timeline-edit-time-step", attr: { type: "button", title: "30 minutes earlier", "aria-label": "30 minutes earlier" } });
          setIcon(earlier, "minus");
          earlier.onclick = () => shiftTime(-30);
          const later = timeControls.createEl("button", { cls: "manager-timeline-edit-time-step", attr: { type: "button", title: "30 minutes later", "aria-label": "30 minutes later" } });
          setIcon(later, "plus");
          later.onclick = () => shiftTime(30);
          const actions = content.createDiv({ cls: "manager-timeline-edit-actions" });
          if (item.entry.kind === "Logged") {
            const remove = actions.createEl("button", { cls: "manager-timeline-edit-delete", attr: { type: "button", title: "Delete log entry", "aria-label": "Delete log entry" } });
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
          const cancel = actions.createEl("button", { text: "Cancel", attr: { type: "button" } });
          cancel.onclick = () => modal.close();
          const save = actions.createEl("button", { cls: "mod-cta", text: "Save", attr: { type: "button" } });
          save.onclick = async () => {
            save.disabled = true;
            title.disabled = true;
            try {
              const selection = { day, start: start.value.trim() };
              resolveJottingTime(selection);
              await notes.editEntry(day, item.entry, title.value, selection);
              modal.close();
              await readNotes();
            } catch (error) {
              new Notice(error instanceof Error ? error.message : "Could not update timeline entry.");
              save.disabled = title.disabled = false;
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
      const text = multiline ? body.createDiv({ cls: "manager-timeline-block" }) : body;
      text.createSpan({ cls: "manager-timeline-kind manager-today-muted", text: item.label });
      renderTimelineTitle(app, text, item.title, item.path, item.path || sourcePath, rules);
      if (reminder && item.entry === reminderLog) {
        const button = text.createEl("button", {
          cls: "manager-timeline-reopen-reminder", attr: { type: "button", "aria-label": "Reopen Timeline Reminder", title: "Reopen Timeline Reminder" }
        });
        setIcon(button, "timer");
        reminder.bind(day, item.entry, button);
      }
      if (item.entry.relatedNotes?.length) {
        const related = body.createDiv({ cls: "manager-timeline-related-notes", attr: { role: "group", "aria-label": "Related notes" } });
        for (const link of item.entry.relatedNotes) renderTimelineTitle(app, related, `[[${link}]]`, "", sourcePath, rules);
      }
    }
    if (!rows.length) list.createEl("p", { cls: "manager-today-muted", text: "No activity for this day yet." });
    const totals = activityNoteTotals(durations, notesByStart);
    totalsPanel.hidden = !totals.length;
    totalsBody.empty();
    const groupedTotals = new Map<string, { duration: number; paths: Set<string | null | undefined>; color: string }>();
    for (const [path, duration] of totals) {
      let color = "var(--text-faint)";
      if (path) color = timelineNoteColor(app, "", path, sourcePath, [], rules, folder) ?? color;
      const key = groupTotalsByColor ? color : `path:${path ?? "shared"}`;
      const group = groupedTotals.get(key) ?? { duration: 0, paths: new Set(), color };
      group.duration += duration;
      group.paths.add(path);
      groupedTotals.set(key, group);
    }
    const displayedTotals = groupTotalsByColor
      ? [...groupedTotals.values()].sort((a, b) => b.duration - a.duration)
      : totals.map(([path, duration]) => ({
        duration,
        paths: new Set<string | null | undefined>([path]),
        color: path ? timelineNoteColor(app, "", path, sourcePath, [], rules, folder) ?? "var(--text-faint)" : "var(--text-faint)"
      })).sort((a, b) => b.duration - a.duration);
    for (const { paths, duration, color } of displayedTotals) {
      const row = totalsBody.createEl("tr");
      const label = row.createEl("th", { attr: { scope: "row" } });
      row.setAttribute("style", `--manager-timeline-note-color: ${color}`);
      const pathList = [...paths];
      if (pathList.length === 1 && pathList[0]) {
        const path = pathList[0];
        renderTimelineTitle(app, label, path.split("/").pop()!.replace(/\.md$/i, ""), path, sourcePath, rules);
      } else if (pathList.length) {
        pathList.forEach((path, index) => {
          if (index) label.createSpan({ text: ", " });
          if (path) {
            renderTimelineTitle(app, label, path.split("/").pop()!.replace(/\.md$/i, ""), path, sourcePath, rules);
          } else {
            label.createSpan({ text: path === null ? "Unlinked activities" : "Simultaneous activities" });
          }
        });
      } else {
        label.setText("Unlinked activities");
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
