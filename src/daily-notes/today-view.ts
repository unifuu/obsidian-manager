import { bindLatestReminderRow } from "../timeline/timeline-reminder-row";
import { FocusReviewModal } from "../timeline/focus-review";
import { DASHBOARD_SHORTCUTS, type DashboardShortcut } from "./dashboard-icons";
import { TimelineReminder } from "../timeline/timeline-reminder";
import { FrequentLogModal } from "../timeline/frequent-log-modal";
import { timelineNoteColor } from "../timeline/timeline-cover";
import { renderTimelineTitle } from "../timeline/timeline-title";
import { attachJottingLinks } from "./jotting-links";
import { defaultJottingTime, formatMinutes, resolveJottingTime, shiftJottingTime } from "../timeline/jotting-time";
import { renderDailyTimeline } from "../timeline/daily-timeline";
import { NoteTimeline } from "../timeline/note-timeline";
import type { TimelineColorOptions } from "../timeline/folder-colors";
import { AppleSchedule } from "../timeline/calendar-timeline";
import { createScheduleBoardState, ScheduleBoard, type ScheduleArtworkSpeedSetting } from "../schedule/schedule-view";
import type { MediaFolderSetting } from "../media-library/library-notes";
import { Component, getFrontMatterInfo, ItemView, MarkdownRenderer, MarkdownView, Menu, Notice, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { findDailyNotesForDay, openOrCreateDailyNote } from "./daily-note-open";
import { renderJournalReview } from "./journal-history-view";
import { renderTimelineStream, shiftStreamDay } from "./stream-view";
import { findSections, localDay, taskLines } from "./today-model";
import { addDashboardRibbonIcon, disableDashboardTooltips } from "../shared/dashboard-tooltips";

const VIEW_TYPE = "manager-today";
let nextTimeOptionsId = 0;
type DashboardNavigation = {
  mediaLibrary: () => Promise<void>;
  devs: () => Promise<void>;
  characters: () => Promise<void>;
  mindsets: () => Promise<void>;
  infras: () => Promise<void>;
  books: () => Promise<void>;
  games: () => Promise<void>;
  anime: () => Promise<void>;
  movies: () => Promise<void>;
  podcasts: () => Promise<void>;
};
type DashboardTab = "Today" | "Scheduler" | "Stream" | "Review" | "Monthly";

class TodayView extends ItemView {
  private renderScope?: Component;
  private addCalendarActions?: (menu: Menu) => void;
  private generation = 0;
  private draft = "";
  private draftTiming?: { day: string; start: string };
  private sending = false;
  private selectedDay?: Date;
  private streamDay?: Date;
  private dateClickTimer?: number;
  private tab: DashboardTab = "Today";
  private monthlyMonth?: Date;
  private readonly scheduleState = createScheduleBoardState();
  constructor(
    leaf: WorkspaceLeaf, private notes: NoteTimeline, private calendar: AppleSchedule,
    private getCoverField: () => string, private getTimelineColors: () => TimelineColorOptions, private getMediaFolder: MediaFolderSetting,
    private dashboardOpeners: DashboardNavigation, private reminder: TimelineReminder, private getShortcuts: () => readonly DashboardShortcut[],
    private artworkSpeed: ScheduleArtworkSpeedSetting
  ) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Dashboard"; }
  getIcon(): string { return "layout-dashboard"; }
  async onOpen(): Promise<void> { await this.refresh(); }
  async onClose(): Promise<void> { this.clear(); }
  async openTab(tab: DashboardTab): Promise<void> {
    this.tab = tab;
    if (tab === "Today") this.selectedDay = undefined;
    await this.refresh();
  }
  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    if (source === "more-options") this.addCalendarActions?.(menu);
  }
  private clear(): void {
    this.generation++;
    if (this.dateClickTimer !== undefined) window.clearTimeout(this.dateClickTimer);
    this.dateClickTimer = undefined;
    if (this.renderScope) this.removeChild(this.renderScope);
    this.renderScope = undefined;
    this.addCalendarActions = undefined;
  }

  private renderScheduler(root: HTMLElement, scope: Component): void {
    const content = root.createEl("section", { cls: "manager-dashboard-scheduler manager-media-schedule" });
    scope.addChild(new ScheduleBoard(this.app, content, "all", this.getMediaFolder,
      this.getCoverField, this.getTimelineColors, this.scheduleState, this.artworkSpeed));
  }

  private async openDailyNote(day: string): Promise<void> {
    const files = findDailyNotesForDay(this.app, day);
    if (files.length > 1) {
      new Notice(`Multiple daily notes match ${day}.`);
      return;
    }
    try {
      const file = files[0] ?? await openOrCreateDailyNote(this.app, day);
      await this.app.workspace.getLeaf(true).openFile(file);
      if (!files.length) void this.refresh();
    } catch (error) {
      new Notice(`Could not open the daily note. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async renderMonthly(root: HTMLElement, scope: Component, isCurrent: () => boolean): Promise<void> {
    const month = this.monthlyMonth ?? new Date();
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    const content = root.createDiv({ cls: "manager-review-content manager-monthly-content" });
    const heading = content.createDiv({ cls: "manager-review-journal-heading" });
    const shift = (amount: number) => {
      const next = new Date(month.getFullYear(), month.getMonth() + amount, 1);
      this.monthlyMonth = next;
      void this.refresh();
    };
    const prev = heading.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Previous month", "aria-label": "Previous month" } });
    setIcon(prev, "chevron-left");
    prev.onclick = () => shift(-1);
    heading.createEl("h3", { text: key });
    const next = heading.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Next month", "aria-label": "Next month" } });
    setIcon(next, "chevron-right");
    next.onclick = () => shift(1);
    const file = this.app.vault.getMarkdownFiles().find(item => item.basename === key || item.basename === `🗓️ ${key}`);
    if (!file) {
      content.createEl("p", { cls: "manager-today-muted", text: `No monthly note ${key}.md found.`, attr: { role: "status" } });
      return;
    }
    const open = heading.createEl("button", { cls: "manager-dashboard-section-link", text: "Open note", attr: { title: "Open " + file.basename, "aria-label": "Open " + file.basename } });
    open.onclick = () => void this.app.workspace.getLeaf(true).openFile(file);
    const source = await this.app.vault.cachedRead(file);
    if (!isCurrent()) return;
    const body = source.slice(getFrontMatterInfo(source).contentStart);
    const panel = content.createDiv({ cls: "manager-today-panel markdown-rendered" });
    await MarkdownRenderer.render(this.app, body, panel, file.path, scope);
    if (!isCurrent()) return;
    panel.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(box => { box.disabled = true; });
    panel.addEventListener("click", event => {
      const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
      const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      void this.app.workspace.openLinkText(path, file.path, true);
    });
  }

  async refresh(): Promise<void> {
    this.clear();
    const generation = this.generation;
    const scope = this.renderScope = this.addChild(new Component());
    this.contentEl.empty();
    this.contentEl.addClass("manager-today-view");
    const root = this.contentEl.createDiv({ cls: "manager-today-page" });
    scope.register(disableDashboardTooltips(root));
    const now = new Date();
    const selected = (this.tab === "Stream" ? this.streamDay : this.tab === "Today" ? this.selectedDay : undefined) ?? now;
    const day = localDay(selected);
    const isToday = day === localDay(now);
    const openFocusReview = () => {
      const modal = new FocusReviewModal(this.app, this.notes, selected, this.getTimelineColors);
      scope.register(() => { if (modal.containerEl.isConnected) modal.close(); });
      modal.open();
    };
    const header = root.createDiv({ cls: "manager-today-header" });
    const title = header.createDiv({ cls: "manager-today-title" });
    title.createEl("h1", { text: "Dashboard" });
    if (this.tab !== "Review" && this.tab !== "Scheduler" && this.tab !== "Monthly") {
      title.createDiv({ cls: "manager-today-muted", text: selected.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) });
    }
    const actions = header.createDiv({ cls: "manager-today-actions" });
    const matchingNotes = () => findDailyNotesForDay(this.app, day);
    for (const id of this.getShortcuts()) {
      const shortcut = DASHBOARD_SHORTCUTS.find(item => item.id === id);
      if (!shortcut) continue;
      const { label, icon } = shortcut;
      const caption = id === "dailyNote" ? "Open today’s daily note" : label;
      const button = actions.createEl("button", { attr: { title: caption, "aria-label": caption } });
      setIcon(button, icon);
      button.onclick = () => {
        if (id === "refresh") {
          this.selectedDay = undefined;
          this.streamDay = undefined;
          void this.refresh();
        } else if (id === "dailyNote") {
          void this.openDailyNote(localDay(now));
        } else {
          void this.dashboardOpeners[id]();
        }
      };
    }
    const nav = root.createDiv({ cls: "manager-today-tabs", attr: { role: "group", "aria-label": "Daily dashboard views" } });
    for (const name of ["Today", "Scheduler", "Stream", "Review", "Monthly"] as const) {
      const label = name === "Stream" ? "Timeline" : name;
      const button = nav.createEl("button", { text: label, cls: this.tab === name ? "is-active" : "", attr: { title: label, "aria-label": label, "aria-pressed": String(this.tab === name) } });
      button.onclick = () => {
        if (this.tab === name) return;
        void this.openTab(name);
      };
    }
    if (this.tab === "Scheduler") {
      this.renderScheduler(root, scope);
      return;
    }
    const reminderRow = this.reminder.supported && (this.tab === "Today" || this.tab === "Stream")
      ? bindLatestReminderRow(scope, this.notes, button => void this.reminder.reopen(button))
      : undefined;
    if (this.tab === "Stream") {
      renderTimelineStream(this.app, root, scope, selected, now, this.notes, this.getCoverField, amount => {
        this.streamDay = shiftStreamDay(selected, amount);
        void this.refresh();
      }, this.getTimelineColors, reminderRow, openFocusReview);
      return;
    }
    if (this.tab === "Review") {
      const content = root.createDiv({ cls: "manager-review-content" });
      await renderJournalReview(this.app, content, scope, () => generation === this.generation);
      return;
    }
    if (this.tab === "Monthly") {
      await this.renderMonthly(root, scope, () => generation === this.generation);
      return;
    }
    const calendar = root.createDiv({ cls: "manager-today-calendar" });
    const shift = (amount: number) => {
      const date = new Date(selected);
      date.setDate(date.getDate() + amount);
      this.selectedDay = date;
      void this.refresh();
    };
    const prev = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Previous day", "aria-label": "Previous day" } });
    setIcon(prev, "chevron-left");
    prev.onclick = () => shift(-1);
    const strip = calendar.createDiv({ cls: "manager-today-date-strip" });
    const monday = new Date(selected);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    for (let i = 0; i < 7; i++) {
      const date = new Date(monday);
      date.setDate(date.getDate() + i);
      const key = localDay(date);
      const fullDate = date.toLocaleDateString("en-US", { dateStyle: "full" });
      const button = strip.createEl("button", { cls: "manager-today-date" + (key === day ? " is-selected" : "") + (key === localDay(now) ? " is-today" : ""), attr: { "aria-label": `${fullDate}. Double-click to open this daily note.`, title: "Double-click to open this daily note", "aria-pressed": String(key === day) } });
      button.createSpan({ cls: "manager-today-date-number", text: String(date.getDate()) });
      button.createSpan({ cls: "manager-today-date-weekday", text: date.toLocaleDateString("en-US", { weekday: "short" }) });
      button.onclick = () => {
        if (this.dateClickTimer !== undefined) window.clearTimeout(this.dateClickTimer);
        strip.querySelectorAll(".manager-today-date.is-selected").forEach(item => item.removeClass("is-selected"));
        button.addClass("is-selected");
        button.setAttribute("aria-pressed", "true");
        this.selectedDay = key === localDay(now) ? undefined : date;
        this.dateClickTimer = window.setTimeout(() => {
          this.dateClickTimer = undefined;
          void this.refresh();
        }, 300);
      };
      button.ondblclick = event => {
        event.preventDefault();
        if (this.dateClickTimer !== undefined) window.clearTimeout(this.dateClickTimer);
        this.dateClickTimer = undefined;
        void this.openDailyNote(key);
      };
    }
    const next = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Next day", "aria-label": "Next day" } });
    setIcon(next, "chevron-right");
    next.onclick = () => shift(1);
    const timeline = root.createDiv();
    const canLog = isToday || day < localDay(now);
    let logInput: HTMLTextAreaElement | undefined;
    this.addCalendarActions = renderDailyTimeline(
      this.app, timeline, scope, selected, this.notes, this.calendar, this.getCoverField, this.getTimelineColors,
      canLog ? () => logInput?.focus() : undefined, openFocusReview, reminderRow
    );
    if (canLog) {
      const composer = root.createDiv({ cls: "manager-today-composer" });
      const captureHeader = composer.createDiv({ cls: "manager-today-section-header" });
      const logTitle = captureHeader.createEl("h2", { cls: "manager-dashboard-heading" });
      setIcon(logTitle.createSpan({ cls: "manager-dashboard-heading-icon" }), "notebook-pen");
      logTitle.createSpan({ text: "Log" });
      if (isToday) {
        const currentLog = captureHeader.createDiv({ cls: "manager-today-current-log", attr: { role: "status", "aria-label": "Current Timeline activity" } });
        const currentTitle = currentLog.createSpan({ cls: "manager-today-current-log-title" });
        const elapsed = currentLog.createSpan({ cls: "manager-today-current-log-elapsed" });
        let latestTime: number | undefined;
        let revision = 0;
        let refreshTimer: number | undefined;
        const updateElapsed = () => {
          if (latestTime === undefined) return;
          const seconds = Math.max(0, Math.floor((Date.now() - latestTime) / 1000));
          const hours = Math.floor(seconds / 3600);
          const minutes = Math.floor(seconds / 60) % 60;
          const time = hours ? `${hours}h ${String(minutes).padStart(2, "0")}m` : minutes ? `${minutes} min` : `${seconds} sec`;
          elapsed.setText(`(${time})`);
        };
        const updateCurrentLog = async () => {
          const expected = ++revision;
          try {
            const latest = await this.notes.latestLog();
            if (generation !== this.generation || expected !== revision) return;
            latestTime = latest?.time;
            currentTitle.empty();
            const { folder, rules } = this.getTimelineColors();
            if (latest?.detail) {
              const sourcePath = latest.path || this.notes.dailyPath(day);
              currentLog.style.setProperty("--manager-today-current-log-color",
                timelineNoteColor(this.app, latest.detail, latest.path, sourcePath, latest.relatedNotes, rules, folder) ?? "var(--text-muted)");
              renderTimelineTitle(this.app, currentTitle, latest.detail.replace(/[\s\u0000]+/g, " ").trim(),
                latest.path, sourcePath, rules);
            } else {
              currentLog.style.removeProperty("--manager-today-current-log-color");
            }
            currentLog.hidden = !latestTime;
            updateElapsed();
          } catch (error) {
            if (generation === this.generation && expected === revision) {
              new Notice("Could not read the current Timeline log. " + (error instanceof Error ? error.message : String(error)));
            }
          }
        };
        scope.register(this.notes.subscribe(changed => {
          if (changed !== day) return;
          window.clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(() => { void updateCurrentLog(); }, 60);
        }));
        scope.register(() => {
          revision++;
          window.clearTimeout(refreshTimer);
          window.clearInterval(elapsedTimer);
        });
        const elapsedTimer = window.setInterval(updateElapsed, 1000);
        void updateCurrentLog();
      }
      const captureBox = composer.createDiv({ cls: "manager-today-capture-box" });
      const input = captureBox.createEl("textarea", { attr: { rows: "3", placeholder: "Write something…", "aria-label": "Log" } });
      logInput = input;
      input.value = this.draft;
      input.oninput = () => { this.draft = input.value; };
      const sourcePath = this.notes.dailyPath(day);
      const closeSuggestions = attachJottingLinks(this.app, scope, input, captureBox, sourcePath, this.getCoverField);
      const controls = captureBox.createDiv({ cls: "manager-today-actions" });
      const frequentLog = controls.createEl("button", { attr: { title: "Choose a frequent log", "aria-label": "Choose a frequent log" } });
      setIcon(frequentLog, "history");
      frequentLog.onclick = () => {
        const modal = new FrequentLogModal(this.app, this.notes, this.getTimelineColors, value => {
          this.draft = value;
          input.value = value;
          input.focus();
        });
        modal.open();
      };
      const timingButton = controls.createEl("button", { attr: { title: "Choose activity time", "aria-label": "Choose activity time", "aria-expanded": "false" } });
      setIcon(timingButton, "clock");
      const timing = captureBox.createDiv({ cls: "manager-jotting-time" });
      let timed = this.draftTiming?.day === day || !isToday;
      const initialStart = this.draftTiming?.day === day ? this.draftTiming.start : defaultJottingTime(now);
      const options = timing.createEl("datalist", { attr: { id: "manager-jotting-times-" + (++nextTimeOptionsId) } });
      for (let minute = 0; minute < 1440; minute += 30) options.createEl("option", { attr: { value: formatMinutes(minute) } });
      const field = (label: string, value: string) => {
        const group = timing.createEl("label", { cls: "manager-jotting-time-field" });
        group.createSpan({ text: label });
        return group.createEl("input", { type: "text", value, attr: { placeholder: "HH:mm", list: options.id, "aria-label": label } });
      };
      const start = field("Time", initialStart);
      const shiftTime = (amount: number) => {
        start.value = shiftJottingTime(start.value, amount, defaultJottingTime(new Date()));
        remember();
      };
      const earlier = timing.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "15 minutes earlier", "aria-label": "15 minutes earlier" } });
      setIcon(earlier, "minus");
      earlier.onclick = () => shiftTime(-15);
      const later = timing.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "15 minutes later", "aria-label": "15 minutes later" } });
      setIcon(later, "plus");
      later.onclick = () => shiftTime(15);
      const remember = () => {
        this.draftTiming = timed ? { day, start: start.value } : undefined;
      };
      const syncTiming = () => {
        timing.toggleClass("is-hidden", !timed);
        timingButton.setAttribute("aria-expanded", String(timed));
        timingButton.toggleClass("is-active", timed);
        remember();
      };
      start.oninput = remember;
      timingButton.onclick = () => {
        if (!isToday) { start.focus(); return; }
        timed = !timed;
        if (timed) {
          start.value = defaultJottingTime(new Date());
        }
        syncTiming();
        if (timed) start.focus();
      };
      syncTiming();
      const save = controls.createEl("button", { attr: { title: "Send", "aria-label": "Send" } });
      setIcon(save, "send");
      const submit = async () => {
        const text = input.value.trim();
        if (!text || this.sending) return;
        if (isToday && localDay(new Date()) !== day) { new Notice("The date changed. Refresh Today before adding an entry."); return; }
        const selection = timed ? { day, start: start.value } : undefined;
        if (selection) {
          try { resolveJottingTime(selection); }
          catch (error) { new Notice(error instanceof Error ? error.message : "Choose a valid activity time."); return; }
        }
        closeSuggestions();
        this.sending = true;
        save.disabled = true;
        input.disabled = true;
        frequentLog.disabled = timingButton.disabled = start.disabled = earlier.disabled = later.disabled = true;
        try {
          await this.notes.jot(text, selection);
          if (this.reminder.supported) {
            try {
              this.reminder.start(text, day, input);
            } catch {
              new Notice("Log saved. Could not start the Timeline Reminder.");
            }
          }
          if (this.draft === input.value) this.draft = "";
          if (generation === this.generation) {
            input.value = "";
            timed = !isToday;
            start.value = defaultJottingTime(new Date());
            syncTiming();
            input.disabled = false;
            input.focus();
          }
        } catch (error) { new Notice("Could not save the entry. Your draft is preserved. " + (error instanceof Error ? error.message : String(error))); }
        finally {
          this.sending = false;
          save.disabled = input.disabled = frequentLog.disabled = timingButton.disabled = start.disabled = earlier.disabled = later.disabled = false;
        }
      };
      save.onclick = () => void submit();
      input.onkeydown = event => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing) {
          event.preventDefault();
          void submit();
        }
      };
    }
    const taskArea = root.createDiv({ cls: "manager-today-task-area" });
    taskArea.createDiv({ cls: "manager-today-muted", text: "Loading tasks…", attr: { role: "status" } });
    root.appendChild(timeline);
    const files = matchingNotes();
    if (files.length !== 1) {
      taskArea.empty();
      taskArea.createEl("p", { text: files.length ? "Multiple daily notes match this date. Open the intended note and resolve the duplicate date before using this dashboard." : "No daily note exists for this date. Use Open daily note in the Dashboard header to create it from your Daily Notes template." });
      return;
    }
    const file = files[0];

    try {
      let source = await this.app.vault.read(file);
      if (generation !== this.generation) return;
      const found = findSections(source, getFrontMatterInfo(source).contentStart);
      const taskSections = found.filter(item => item.kind === "tasks");
      const checklist = taskSections.flatMap(part => taskLines(part.body, part.start));

      taskArea.empty();
      const section = taskArea.createEl("section", { cls: "manager-today-section manager-today-section-tasks" });
      const heading = section.createDiv({ cls: "manager-today-section-header" });
      const tasksTitle = heading.createEl("h2", { cls: "manager-dashboard-heading" });
      const sectionLink = (title: HTMLElement, label: string, icon: string, section?: (typeof found)[number]) => {
        const button = title.createEl("button", { cls: "manager-dashboard-section-link", attr: { title: "Open " + label + " in daily note", "aria-label": "Open " + label + " in daily note" } });
        setIcon(button.createSpan({ cls: "manager-dashboard-heading-icon" }), icon);
        button.createSpan({ text: label });
        const originalLine = section ? Math.max(0, source.slice(0, section.start).trimEnd().split("\n").length - 1) : undefined;
        button.onclick = async () => {
          const heading = this.app.metadataCache.getFileCache(file)?.headings?.find(item => item.heading === section?.heading);
          const line = heading?.position.start.line ?? originalLine;
          const leaf = this.app.workspace.getLeaf(true);
          await leaf.openFile(file, { active: true, eState: line === undefined ? {} : { line } });
          if (line !== undefined && leaf.view instanceof MarkdownView && leaf.view.getMode() === "source") {
            const position = { line, ch: 0 };
            leaf.view.editor.setCursor(position);
            leaf.view.editor.scrollIntoView({ from: position, to: position }, true);
          }
        };
      };
      sectionLink(tasksTitle, "Tasks", "list-todo", taskSections[0]);
      const counts = heading.createSpan({ cls: "manager-today-muted" });
      const updateCounts = () => {
        const pending = checklist.filter(item => item.status === " ").length;
        counts.setText(pending + " open · " + (checklist.length - pending) + " done");
      };
      updateCounts();
      if (!taskSections.length) section.createDiv({ cls: "manager-today-muted", text: "No tasks section in this note." });
      const queuedTaskEdits: Array<{
        match: (typeof taskSections)[number];
        row: (typeof checklist)[number];
        index: number;
        status: string;
        previousStatus: string;
        item?: HTMLLIElement;
        placeTask: (item: HTMLLIElement, index: number) => void;
      }> = [];
      let saving = false;
      const saveQueuedTaskEdits = async () => {
        if (saving) return;
        saving = true;
        while (queuedTaskEdits.length) {
          const edit = queuedTaskEdits.shift()!;
          let updated = source;
          try {
            await this.notes.editTasks(file, current => {
              const liveSection = findSections(current, getFrontMatterInfo(current).contentStart)
                .filter(part => part.kind === "tasks")[taskSections.indexOf(edit.match)];
              if (!liveSection || liveSection.heading !== edit.match.heading) throw new Error("Task section has changed");
              const liveRow = taskLines(liveSection.body, liveSection.start)[edit.index];
              if (!liveRow || liveRow.text !== edit.row.text) throw new Error("Task list has changed");
              updated = current.slice(0, liveRow.statusOffset) + edit.status + current.slice(liveRow.statusOffset + 1);
              return updated;
            });
            source = updated;
          } catch {
            if (!queuedTaskEdits.some(next => next.row === edit.row)) edit.row.status = edit.previousStatus;
            updateCounts();
            new Notice("Could not save the task. Refresh and try again.");
          }
          edit.item?.toggleClass("manager-task-completed", edit.row.status.toLowerCase() === "x");
          edit.item?.setAttribute("data-task", edit.row.status);
          edit.item?.toggleClass("is-checked", edit.row.status.toLowerCase() === "x");
          if (edit.item) edit.placeTask(edit.item, edit.index);
          const checkbox = edit.item?.querySelector<HTMLInputElement>(".manager-owned-task-checkbox");
          if (checkbox) {
            checkbox.checked = edit.row.status.toLowerCase() === "x";
            checkbox.setAttribute("data-task", edit.row.status);
          }
        }
        saving = false;
      };
      for (const match of taskSections) {
        const panel = section.createDiv({ cls: "manager-today-panel" });
        const body = panel.createDiv({ cls: "markdown-rendered" });
        const rows = checklist.filter(row => row.statusOffset >= match.start && row.statusOffset < match.end);
        // Render the original list and its nested Markdown with a slot for each control.
        // Vault offsets identify tasks even if an embed renders extra checkboxes.
        let prefix = "manager-task-slot-";
        while (match.body.includes(prefix)) prefix += "x";
        let markdown = match.body;
        for (const row of rows.slice().reverse()) {
          const offset = row.statusOffset - match.start;
          markdown = markdown.slice(0, offset - 1) + "`" + prefix + row.statusOffset + "`" + markdown.slice(offset + 2);
        }
        await MarkdownRenderer.render(this.app, markdown, body, file.path, scope);
        if (generation !== this.generation) return;
        const slots = new Map(Array.from(body.querySelectorAll("code"))
          .filter(el => !el.closest(".internal-embed"))
          .map(el => [el.textContent, el]));
        const originalLists = Array.from(body.querySelectorAll("ul, ol"));
        const columns = body.createDiv({ cls: "manager-task-columns" });
        const makeColumn = () => {
          const column = columns?.createDiv({ cls: "manager-task-column" });
          return column?.createEl("ul", { cls: "contains-task-list manager-task-column-list" });
        };
        const openList = makeColumn();
        const doneList = makeColumn();
        const placeTask = (item: HTMLLIElement, index: number) => {
          const list = rows[index].status === " " ? openList : doneList;
          if (!list) return;
          item.dataset.managerTaskIndex = String(index);
          const next = Array.from(list.children).find(child => Number((child as HTMLElement).dataset.managerTaskIndex) > index);
          list.insertBefore(item, next ?? null);
        };
        rows.forEach((row, index) => {
          const slot = slots.get(prefix + row.statusOffset);
          if (!slot) return;
          const item = slot.closest("li");
          item?.addClass("task-list-item");
          const checkbox = slot.ownerDocument.createElement("input");
          checkbox.type = "checkbox";
          checkbox.className = "manager-owned-task-checkbox";
          checkbox.disabled = !/^[ xX]$/.test(row.status);
          checkbox.setAttribute("aria-label", row.text || "Toggle task");
          slot.replaceWith(checkbox);
          const updateStyle = () => {
            checkbox.checked = row.status.toLowerCase() === "x";
            item?.toggleClass("manager-task-completed", checkbox.checked);
            item?.setAttribute("data-task", row.status);
            item?.toggleClass("is-checked", checkbox.checked);
            checkbox.setAttribute("data-task", row.status);
          };
          updateStyle();
          if (item) placeTask(item, index);
          checkbox.addEventListener("click", event => {
            event.stopImmediatePropagation();
            event.preventDefault();
            const status = row.status === " " ? "x" : " ";
            const previousStatus = row.status;
            row.status = status;
            updateStyle();
            if (item) placeTask(item, index);
            updateCounts();
            queuedTaskEdits.push({ match, row, index, status, previousStatus, item: item ?? undefined, placeTask });
            void saveQueuedTaskEdits();
          });
        });
        for (const list of originalLists.reverse()) if (!list.children.length) list.remove();
        body.onclick = event => {
          const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
          const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
          if (path) { event.preventDefault(); event.stopPropagation(); void this.app.workspace.openLinkText(path, file.path, true); }
        };
      }
    } catch { if (generation === this.generation) { taskArea.empty(); taskArea.createEl("p", { text: "Could not read the selected note." }); } }
  }
}

export function registerTodayView(
  plugin: Plugin, getCoverField: () => string, getTimelineFolder: () => string,
  getTimelineColors: () => TimelineColorOptions, getMediaFolder: MediaFolderSetting, navigation: DashboardNavigation,
  getShortcuts: () => readonly DashboardShortcut[],
  artworkSpeed: ScheduleArtworkSpeedSetting
): { open: () => Promise<void>; openScheduler: () => Promise<void>; refresh: () => void } {
  const notes = new NoteTimeline(plugin, getTimelineFolder);
  const calendar = new AppleSchedule(plugin);
  const reminder = new TimelineReminder(plugin, notes, getTimelineColors);
  plugin.registerView(VIEW_TYPE, leaf => new TodayView(leaf, notes, calendar, getCoverField, getTimelineColors, getMediaFolder, navigation, reminder, getShortcuts, artworkSpeed));
  const open = async (tab?: DashboardTab) => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    if (leaf.view instanceof TodayView) {
      if (tab) await leaf.view.openTab(tab);
      else if (existing) await leaf.view.refresh();
    }
    await plugin.app.workspace.revealLeaf(leaf);
  };
  addDashboardRibbonIcon(plugin, "layout-dashboard", "Open dashboard", () => void open());
  plugin.addCommand({ id: "open-today", name: "Open Dashboard", callback: () => void open() });
  return {
    open: () => open(),
    openScheduler: () => open("Scheduler"),
    refresh: () => {
      for (const leaf of plugin.app.workspace.getLeavesOfType(VIEW_TYPE)) {
        if (leaf.view instanceof TodayView) void leaf.view.refresh();
      }
    }
  };
}
